// Customer-facing proposal PDF. Never prints cost, margin, or per-item labor hours.
import { billingSchedule, billingSummary, formatProposalNumber, lineTotal, proposalTotals, type ProposalContent } from "./proposal";

export type ProposalPdfInput = {
  number: number;
  title: string;
  createdAt: number;
  validUntil: string | null;
  content: ProposalContent;
  workspace: { name: string; logoUrl: string | null };
  customer: { name: string; contactName: string; email: string; phone: string; address: string } | null;
  project: { name: string; siteName: string; address: string } | null;
};

const money = (value: number) => value.toLocaleString("en-US", { style: "currency", currency: "USD" });
const quantity = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 2 });
const dateText = (value: number | string) => new Date(typeof value === "string" ? `${value}T12:00:00` : value).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

async function loadLogo(url: string | null) {
  if (!url) return null;
  try {
    const response = await fetch(url, { cache: "force-cache" });
    if (!response.ok) return null;
    const blob = await response.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(blob); });
    const image = await new Promise<HTMLImageElement>((resolve, reject) => { const element = new Image(); element.onload = () => resolve(element); element.onerror = reject; element.src = dataUrl; });
    // Re-encode through a canvas so WebP logos work in jsPDF.
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    canvas.getContext("2d")!.drawImage(image, 0, 0);
    return { data: canvas.toDataURL("image/png"), ratio: image.naturalWidth / Math.max(1, image.naturalHeight) };
  } catch { return null; }
}

export async function buildProposalPdf(input: ProposalPdfInput) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "letter", compress: true });
  const logo = await loadLogo(input.workspace.logoUrl);
  const { content } = input;
  const totals = proposalTotals(content);
  const pageWidth = pdf.internal.pageSize.getWidth(), pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 48, width = pageWidth - margin * 2, bottom = pageHeight - 54;
  const ink: [number, number, number] = [7, 26, 47], muted: [number, number, number] = [99, 115, 136], accent: [number, number, number] = [6, 119, 249], line: [number, number, number] = [219, 228, 238];
  const number = formatProposalNumber(input.number);
  let y = margin;

  const ensure = (height: number, onNewPage?: () => void) => { if (y + height > bottom) { pdf.addPage(); y = margin; onNewPage?.(); } };
  const setText = (size: number, style: "normal" | "bold" = "normal", color = ink) => { pdf.setFont("helvetica", style); pdf.setFontSize(size); pdf.setTextColor(...color); };
  const heading = (label: string) => { ensure(40); y += 10; setText(9, "bold", accent); pdf.text(label.toUpperCase(), margin, y); y += 6; pdf.setDrawColor(...line); pdf.line(margin, y, margin + width, y); y += 14; };
  const paragraph = (value: string, size = 9.5) => {
    setText(size);
    for (const raw of value.trim().split("\n")) {
      const lines = raw.trim() ? pdf.splitTextToSize(raw, width) as string[] : [""];
      for (const text of lines) { ensure(size * 1.45); pdf.text(text, margin, y); y += size * 1.45; }
    }
    y += 4;
  };

  // Header
  if (logo) { const height = 46, logoWidth = Math.min(170, height * logo.ratio); pdf.addImage(logo.data, "PNG", margin, y - 6, logoWidth, logoWidth / logo.ratio); }
  else { setText(16, "bold"); pdf.text(input.workspace.name, margin, y + 14); }
  setText(22, "bold"); pdf.text("PROPOSAL", margin + width, y + 10, { align: "right" });
  setText(9, "normal", muted);
  pdf.text([`${number}`, `Date: ${dateText(input.createdAt)}`, ...(input.validUntil ? [`Valid until: ${dateText(input.validUntil)}`] : [])], margin + width, y + 26, { align: "right" });
  y += 72;

  // Customer / project block
  const column = (label: string, rows: string[], x: number) => { setText(8, "bold", muted); pdf.text(label, x, y); setText(10); let rowY = y + 15; for (const row of rows.filter(Boolean)) for (const text of pdf.splitTextToSize(row, width / 2 - 16) as string[]) { pdf.text(text, x, rowY); rowY += 13; } return rowY; };
  const customer = input.customer;
  const left = column("PREPARED FOR", customer ? [customer.name, customer.contactName, customer.address, [customer.phone, customer.email].filter(Boolean).join(" · ")] : ["—"], margin);
  const right = column("PROJECT", [input.title, input.project?.name !== input.title ? input.project?.name || "" : "", input.project?.siteName || "", input.project?.address || ""], margin + width / 2 + 8);
  y = Math.max(left, right) + 8;

  if (content.scopeOfWork.trim()) { heading("Scope of work"); paragraph(content.scopeOfWork); }

  // Items, grouped by section
  heading("Equipment & materials");
  const columns = [{ label: "QTY", x: margin, align: "left" as const }, { label: "PART #", x: margin + 40 }, { label: "DESCRIPTION", x: margin + 140 }, { label: "UNIT PRICE", x: margin + width - 80, align: "right" as const }, { label: "AMOUNT", x: margin + width, align: "right" as const }];
  const tableHeader = () => { setText(7.5, "bold", muted); for (const item of columns) pdf.text(item.label, item.x, y, { align: item.align || "left" }); y += 5; pdf.setDrawColor(...line); pdf.line(margin, y, margin + width, y); y += 12; };
  tableHeader();
  const sections = new Map<string, typeof content.lines>();
  for (const item of content.lines) { const key = item.section || "Other"; sections.set(key, [...(sections.get(key) || []), item]); }
  for (const [section, items] of sections) {
    if (sections.size > 1) { ensure(30, tableHeader); setText(9, "bold", accent); pdf.text(section, margin, y); y += 13; }
    for (const item of items) {
      const description = [item.description, [item.manufacturer, item.model].filter(Boolean).join(" ")].filter(Boolean).join(" — ");
      const wrapped = pdf.splitTextToSize(description, width - 140 - 170) as string[];
      const partLines = pdf.splitTextToSize(item.partNumber || "", 92) as string[];
      const height = Math.max(wrapped.length, partLines.length, 1) * 11 + 5;
      ensure(height, tableHeader);
      setText(9);
      pdf.text(`${quantity(item.quantity)}${item.unit && item.unit !== "ea" ? ` ${item.unit}` : ""}`, margin, y);
      pdf.text(partLines, margin + 40, y);
      pdf.text(wrapped, margin + 140, y);
      pdf.text(item.unitSell == null ? "Included" : money(item.unitSell), margin + width - 80, y, { align: "right" });
      pdf.text(item.unitSell == null ? "—" : money(lineTotal(item)), margin + width, y, { align: "right" });
      y += height;
    }
  }

  // Project labor as one line
  ensure(40, tableHeader);
  pdf.setDrawColor(...line); pdf.line(margin, y - 6, margin + width, y - 6); y += 6;
  setText(9, "bold"); pdf.text("Project Labor", margin + 40, y);
  setText(9); const laborText = pdf.splitTextToSize(`${content.laborDescription} (${quantity(content.laborHours)} hours)`, width - 140 - 170) as string[];
  pdf.text(laborText, margin + 140, y);
  setText(9, "bold"); pdf.text(money(totals.labor), margin + width, y, { align: "right" });
  y += laborText.length * 11 + 10;

  // Totals
  const totalRow = (label: string, value: string, strong = false) => { ensure(18); setText(strong ? 11 : 9.5, strong ? "bold" : "normal", strong ? ink : muted); pdf.text(label, margin + width - 170, y); setText(strong ? 11 : 9.5, strong ? "bold" : "normal"); pdf.text(value, margin + width, y, { align: "right" }); y += strong ? 18 : 14; };
  ensure(80);
  pdf.setDrawColor(...line); pdf.line(margin + width - 180, y - 4, margin + width, y - 4); y += 8;
  totalRow("Equipment & materials", money(totals.materials));
  totalRow("Project labor", money(totals.labor));
  if (totals.tax) totalRow(`Sales tax (${content.taxPercent}%${content.taxLabor ? "" : " on materials"})`, money(totals.tax));
  pdf.setDrawColor(...ink); pdf.line(margin + width - 180, y - 6, margin + width, y - 6); y += 6;
  totalRow("Total", money(totals.total), true);

  // Billing
  heading("Payment terms");
  setText(9.5); pdf.text(billingSummary(content.billing), margin, y); y += 16;
  for (const row of billingSchedule(content.billing, totals.total)) {
    ensure(15); setText(9.5);
    pdf.text(row.label, margin, y); pdf.text(`${row.percent}%`, margin + width - 120, y, { align: "right" }); pdf.text(money(row.amount), margin + width, y, { align: "right" }); y += 14;
  }

  if (content.exclusions.trim()) { heading("Exclusions"); paragraph(content.exclusions, 9); }
  if (content.terms.trim()) { heading("Terms & conditions"); paragraph(content.terms, 9); }

  // Acceptance
  ensure(120); heading("Acceptance");
  paragraph(`The above prices, scope, and terms are accepted. ${input.workspace.name} is authorized to proceed as specified, with payment as outlined above.`, 9);
  y += 26;
  const signature = (label: string, x: number, lineWidth: number) => { pdf.setDrawColor(...ink); pdf.line(x, y, x + lineWidth, y); setText(8, "normal", muted); pdf.text(label, x, y + 11); };
  signature("Authorized signature", margin, 200); signature("Printed name", margin + 220, 160); signature("Date", margin + 400, width - 400);

  // Footer on every page
  const pages = pdf.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page); setText(8, "normal", muted);
    pdf.text(`${input.workspace.name} · ${number}`, margin, pageHeight - 28);
    pdf.text(`Page ${page} of ${pages}`, margin + width, pageHeight - 28, { align: "right" });
  }
  const fileName = `${number} ${input.title}`.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") + ".pdf";
  return { blob: pdf.output("blob"), fileName };
}
