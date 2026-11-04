// Printable network plan: stacking plan, one page per rack (front and rear elevations), and an equipment list.
import { CATEGORIES, MEDIA, RACK_KINDS, backboneTotals, linkLabel, rackBillOfMaterials, rackSummary, roomLabel, stackingLayout, type NetworkDesign } from "./network-design";

type Rgb = [number, number, number];
const hex = (value: string): Rgb => [parseInt(value.slice(1, 3), 16), parseInt(value.slice(3, 5), 16), parseInt(value.slice(5, 7), 16)];
const INK: Rgb = [7, 26, 47], MUTED: Rgb = [99, 115, 136], LINE: Rgb = [200, 210, 222], ACCENT: Rgb = [6, 119, 249];

export async function buildNetworkDesignPdf(design: NetworkDesign, projectName: string, planName: string) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "letter", orientation: design.floors.length ? "landscape" : "portrait", compress: true });
  const margin = 36;
  let first = true;
  const page = (orientation: "landscape" | "portrait") => { if (!first) pdf.addPage("letter", orientation); first = false; return { width: pdf.internal.pageSize.getWidth(), height: pdf.internal.pageSize.getHeight() }; };
  const setText = (size: number, style: "normal" | "bold" = "normal", color: Rgb = INK) => { pdf.setFont("helvetica", style); pdf.setFontSize(size); pdf.setTextColor(...color); };
  const header = (title: string, subtitle: string, width: number) => {
    setText(8, "bold", ACCENT); pdf.text(`${projectName} · ${planName}`.toUpperCase(), margin, margin);
    setText(16, "bold"); pdf.text(title, margin, margin + 20);
    setText(9, "normal", MUTED); pdf.text(subtitle, margin, margin + 34);
    pdf.setDrawColor(...LINE); pdf.line(margin, margin + 42, width - margin, margin + 42);
    return margin + 58;
  };
  const fit = (value: string, maxWidth: number) => { let text = value; while (text.length > 1 && pdf.getTextWidth(text) > maxWidth) text = text.slice(0, -2) + "…"; return text; };

  // Stacking plan
  if (design.floors.length) {
    const { width, height } = page("landscape");
    const top = header("Stacking plan", `${design.floors.length} floors · ${design.rooms.length} telecom rooms · ${design.links.length} backbone runs`, width);
    const layout = stackingLayout(design);
    const totals = backboneTotals(design.links);
    const available = { width: width - margin * 2, height: height - top - margin - (totals.length ? 18 + totals.length * 12 : 0) };
    const scale = Math.min(1, available.width / layout.width, available.height / layout.height);
    const x = (value: number) => margin + value * scale, y = (value: number) => top + value * scale;
    layout.floors.forEach((floor, index) => {
      pdf.setFillColor(...(index % 2 ? [244, 247, 250] as Rgb : [250, 252, 253] as Rgb)); pdf.setDrawColor(...LINE);
      pdf.rect(x(0), y(floor.y), layout.width * scale, floor.height * scale, "FD");
      setText(10 * Math.max(scale, 0.7), "bold"); pdf.text(floor.name, x(12), y(floor.y + floor.height / 2) + 3);
    });
    pdf.setLineWidth(Math.max(1.2, 2.4 * scale));
    for (const link of layout.links) {
      pdf.setDrawColor(...hex(link.color));
      for (let index = 1; index < link.points.length; index++) pdf.line(x(link.points[index - 1][0]), y(link.points[index - 1][1]), x(link.points[index][0]), y(link.points[index][1]));
    }
    pdf.setLineWidth(1);
    for (const room of layout.rooms) {
      pdf.setFillColor(...(room.kind === "MDF" ? [221, 236, 253] as Rgb : [255, 255, 255] as Rgb)); pdf.setDrawColor(...(room.kind === "MDF" ? ACCENT : [120, 136, 152] as Rgb));
      pdf.roundedRect(x(room.x), y(room.y), room.width * scale, room.height * scale, 4, 4, "FD");
      setText(9 * Math.max(scale, 0.75), "bold"); pdf.text(fit(room.label, room.width * scale - 8), x(room.x + room.width / 2), y(room.y + 22), { align: "center" });
      setText(8 * Math.max(scale, 0.75), "normal", MUTED); pdf.text(`${room.racks} ${room.racks === 1 ? "rack" : "racks"}`, x(room.x + room.width / 2), y(room.y + 39), { align: "center" });
    }
    for (const link of layout.links) { setText(7.5 * Math.max(scale, 0.8), "normal", hex(link.color)); pdf.text(link.label, x(link.labelAt[0] + 6), y(link.labelAt[1] - 4)); }
    let rowY = y(layout.height) + 16;
    if (totals.length) { setText(9, "bold"); pdf.text("Backbone totals", margin, rowY); rowY += 13; }
    for (const total of totals) { setText(8.5); pdf.text(`${total.label}: ${total.runs} ${total.runs === 1 ? "run" : "runs"}, ${total.cables} ${total.cables === 1 ? "cable" : "cables"}${total.strands ? `, ${total.strands} ${total.unit}` : ""}`, margin, rowY); rowY += 12; }
  }

  // One page per rack
  for (const rack of design.racks) {
    const { width, height } = page("portrait");
    const room = design.rooms.find(item => item.id === rack.roomId);
    const floor = design.floors.find(item => item.id === room?.floorId);
    const summary = rackSummary(rack, design.devices);
    const top = header(rack.name, [floor?.name, room ? roomLabel(room) : "", `${rack.heightU}U ${RACK_KINDS.find(kind => kind.id === rack.kind)!.label.toLowerCase()}`].filter(Boolean).join(" · "), width);
    const devices = design.devices.filter(device => device.rackId === rack.id).sort((a, b) => b.positionU - a.positionU);
    const listHeight = Math.min(240, 30 + devices.length * 11);
    const elevationHeight = height - top - margin - listHeight - 40;
    const unit = Math.min(14, elevationHeight / rack.heightU);
    const columnWidth = (width - margin * 2 - 24) / 2, rail = 18, body = Math.min(200, columnWidth - rail * 2);
    (["FRONT", "REAR"] as const).forEach((face, column) => {
      const left = margin + column * (columnWidth + 24) + (columnWidth - body - rail * 2) / 2, startY = top + 14;
      setText(9, "bold", MUTED); pdf.text(face === "FRONT" ? "FRONT" : "REAR", left + rail + body / 2, top + 6, { align: "center" });
      pdf.setDrawColor(...INK); pdf.setFillColor(255, 255, 255); pdf.rect(left, startY, body + rail * 2, rack.heightU * unit, "FD");
      for (let index = 0; index < rack.heightU; index++) {
        const lineY = startY + index * unit;
        pdf.setDrawColor(...LINE); pdf.line(left + rail, lineY, left + rail + body, lineY);
        setText(Math.min(7, unit * 0.6), "normal", MUTED); pdf.text(String(rack.heightU - index), left + rail / 2, lineY + unit * 0.7, { align: "center" }); pdf.text(String(rack.heightU - index), left + rail * 1.5 + body, lineY + unit * 0.7, { align: "center" });
      }
      for (const device of devices.filter(item => item.face === face || item.fullDepth)) {
        const deviceTop = startY + (rack.heightU - (device.positionU + device.heightU - 1)) * unit, deviceHeight = device.heightU * unit;
        const own = device.face === face;
        pdf.setFillColor(...(own ? hex(CATEGORIES.find(item => item.id === device.category)!.color) : [226, 231, 237] as Rgb)); pdf.setDrawColor(...INK);
        pdf.rect(left + rail + 1, deviceTop + 0.5, body - 2, deviceHeight - 1, "FD");
        setText(Math.min(7.5, unit * 0.62), own ? "bold" : "normal", own ? [255, 255, 255] : MUTED);
        pdf.text(fit(own ? `${device.name}${device.model ? ` · ${device.model}` : ""}` : `${device.name} (${device.face.toLowerCase()})`, body - 10), left + rail + 5, deviceTop + Math.min(deviceHeight, unit) * 0.7);
      }
    });
    let rowY = top + 14 + rack.heightU * unit + 22;
    setText(8.5, "normal", MUTED);
    pdf.text(`${summary.usedU}U used / ${summary.freeU}U free · ${summary.powerWatts} W · PoE budget ${summary.poeBudgetWatts} W · ${summary.patchPorts} patch / ${summary.switchPorts} switch ports · ${summary.weightLbs} lb`, margin, rowY);
    if (summary.problems.length) { rowY += 12; setText(8.5, "bold", [192, 57, 43]); pdf.text(fit(`Conflicts: ${summary.problems.join("; ")}`, width - margin * 2), margin, rowY); }
    rowY += 18;
    const columns = [{ label: "U", x: margin }, { label: "EQUIPMENT", x: margin + 44 }, { label: "MANUFACTURER / MODEL", x: margin + 250 }, { label: "SIDE", x: margin + 420 }, { label: "PORTS", x: margin + 470 }, { label: "WATTS", x: width - margin, align: "right" as const }];
    setText(7, "bold", MUTED); for (const item of columns) pdf.text(item.label, item.x, rowY, { align: item.align || "left" });
    rowY += 4; pdf.setDrawColor(...LINE); pdf.line(margin, rowY, width - margin, rowY); rowY += 10;
    for (const device of devices) {
      if (rowY > height - margin) { setText(8, "normal", MUTED); pdf.text(`…and ${devices.length - devices.indexOf(device)} more`, margin, rowY); break; }
      setText(8);
      pdf.text(device.heightU > 1 ? `${device.positionU}–${device.positionU + device.heightU - 1}` : String(device.positionU), margin, rowY);
      pdf.text(fit(device.name, 200), margin + 44, rowY);
      pdf.text(fit([device.manufacturer, device.model].filter(Boolean).join(" ") || "—", 165), margin + 250, rowY);
      pdf.text(device.fullDepth ? "Full" : device.face === "FRONT" ? "Front" : "Rear", margin + 420, rowY);
      pdf.text(device.ports ? String(device.ports) : "—", margin + 470, rowY);
      pdf.text(device.powerWatts ? String(device.powerWatts) : "—", width - margin, rowY, { align: "right" });
      rowY += 11;
    }
  }

  // Equipment list across all racks
  const bom = rackBillOfMaterials(design);
  if (bom.length) {
    const { width, height } = page("portrait");
    let rowY = header("Rack equipment list", `${design.racks.length} racks · ${design.devices.length} rack-mounted items`, width);
    const columns = [{ label: "QTY", x: margin }, { label: "ITEM", x: margin + 40 }, { label: "MANUFACTURER", x: margin + 300 }, { label: "MODEL", x: margin + 420 }];
    setText(7, "bold", MUTED); for (const item of columns) pdf.text(item.label, item.x, rowY);
    rowY += 4; pdf.setDrawColor(...LINE); pdf.line(margin, rowY, width - margin, rowY); rowY += 11;
    for (const row of bom) {
      if (rowY > height - margin) { pdf.addPage("letter", "portrait"); rowY = margin + 10; }
      setText(9); pdf.text(String(row.quantity), margin, rowY); pdf.text(fit(row.name, 250), margin + 40, rowY); pdf.text(fit(row.manufacturer || "—", 110), margin + 300, rowY); pdf.text(fit(row.model || "—", width - margin - 420 - margin), margin + 420, rowY);
      rowY += 13;
    }
    if (design.links.length) {
      rowY += 10; setText(10, "bold"); pdf.text("Backbone runs", margin, rowY); rowY += 14;
      const roomName = (id: string) => { const room = design.rooms.find(item => item.id === id); return room ? roomLabel(room) : "?"; };
      for (const link of design.links) {
        if (rowY > height - margin) { pdf.addPage("letter", "portrait"); rowY = margin + 10; }
        setText(9); pdf.setFillColor(...hex(MEDIA.find(item => item.id === link.media)!.color)); pdf.rect(margin, rowY - 6, 6, 6, "F");
        pdf.text(fit(`${roomName(link.fromRoomId)} → ${roomName(link.toRoomId)}: ${linkLabel(link)}`, width - margin * 2 - 12), margin + 12, rowY);
        rowY += 13;
      }
    }
  }

  const pages = pdf.getNumberOfPages();
  for (let index = 1; index <= pages; index++) {
    pdf.setPage(index);
    const { width, height } = { width: pdf.internal.pageSize.getWidth(), height: pdf.internal.pageSize.getHeight() };
    setText(7.5, "normal", MUTED); pdf.text(`Page ${index} of ${pages}`, width - margin, height - 18, { align: "right" });
  }
  const fileName = `${projectName} ${planName} network plan`.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") + ".pdf";
  return { blob: pdf.output("blob"), fileName };
}
