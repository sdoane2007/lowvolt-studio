"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { roundedWireFeet, buildWireEstimate, type WireRow } from "@/app/lib/wire-estimate";
export function WireEstimateReport({ projectId, projectName, prints }: { projectId: string; projectName: string; prints: { id: string; name: string; layoutJson?: string | null }[] }) {
  const estimate = useMemo(() => buildWireEstimate(prints), [prints]);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const feet = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  async function download() {
    setExporting(true); setError("");
    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ unit: "pt", format: "letter" });
      let y = 40;
      const write = (text: string, bold = false) => {
        pdf.setFont("helvetica", bold ? "bold" : "normal"); pdf.setFontSize(bold ? 12 : 10);
        const lines = pdf.splitTextToSize(text, 530) as string[];
        for (const line of lines) { if (y > 744) { pdf.addPage(); y = 40; } pdf.text(line, 40, y); y += 15; }
      };
      write("LOWVOLT STUDIO - WIRE ESTIMATE", true); write(projectName); write(`Generated ${new Date().toLocaleDateString()}`);
      write("Base footage = length per run x cable runs. Overage is applied per device.");
      write("Totals round up to whole feet after summing each wire type.");
      write(`${estimate.missing.length} devices need wire information; ${estimate.excluded} marked no cable required.`);
      y += 12; write("PROJECT TOTALS", true);
      const row = (r: WireRow) => write(`${r.type}: ${r.devices} devices / ${r.runs} runs | Base ${feet(r.base)} ft + overage ${feet(r.total-r.base)} ft | Total ${roundedWireFeet(r.total).toLocaleString()} ft`);
      estimate.totals.forEach(row);
      y += 12; write("BY PRINT", true);
      let previous = "";
      for (const r of estimate.rows) { if (r.printId !== previous) { y += 8; write(r.printName, true); previous = r.printId; } row(r); }
      if (estimate.missing.length) { y += 12; write("INCOMPLETE - NOT INCLUDED IN TOTALS", true); for (const item of estimate.missing) write(`${item.printName} - Page ${item.page} - ${item.label}`); }
      pdf.save(`${projectName.replace(/[^a-z0-9_-]+/gi, "-") || "project"}-wire-estimate.pdf`);
    } catch { setError("The wire estimate PDF could not be created. Please try again."); }
    finally { setExporting(false); }
  }
  const table = (rows: WireRow[], byPrint: boolean) => <div className="report-table-wrap"><table className="report-table"><thead><tr>{byPrint && <th>Print</th>}<th>Wire type</th><th>Devices</th><th>Cable runs</th><th>Base ft</th><th>Overage ft</th><th>Total ft</th></tr></thead><tbody>{rows.map(row => <tr key={row.key}>{byPrint && <td><Link href={`/projects/${projectId}/prints/${row.printId}`}>{row.printName}</Link></td>}<td>{row.type}</td><td>{row.devices}</td><td>{row.runs}</td><td>{feet(row.base)}</td><td>{feet(row.total-row.base)}</td><td><strong>{roundedWireFeet(row.total).toLocaleString()}</strong></td></tr>)}</tbody></table></div>;
  return <section className="panel report-panel wire-report">
    <div className="panel-head"><div><h2>Wire estimate</h2><p>Choose wire type, length per run, cable runs, and overage in each device’s Wire estimate section.</p></div><button type="button" className="action-button secondary" disabled={exporting || !estimate.totals.length} onClick={() => void download()}>{exporting ? "Preparing PDF…" : "Download wire estimate PDF"}</button></div>
    <p className="wire-report-note">Each device uses its saved overage percentage (25% by default). Totals include all pages and door-package devices. Total footage is rounded up by wire type.</p>
    {error && <p role="alert" className="error-banner">{error}</p>}
    {!!estimate.missing.length && <details className="wire-report-note"><summary>{estimate.missing.length} devices need wire type or length — excluded from totals</summary><ul>{estimate.missing.map((item,index) => <li key={index}><Link href={`/projects/${projectId}/prints/${item.printId}`}>{item.printName}</Link> · Page {item.page} · {item.label}</li>)}</ul></details>}
    {!!estimate.excluded && <p className="wire-report-note">{estimate.excluded} devices marked “No cable required.”</p>}
    {estimate.totals.length ? <><h3 className="wire-report-note">Project totals by wire type</h3>{table(estimate.totals, false)}<h3 className="wire-report-note">Wire by print</h3>{table(estimate.rows, true)}</> : <div className="panel-empty"><b>No wire estimates yet</b>Select a device on a print and open Wire estimate to enter its cable information.</div>}
  </section>;
}
