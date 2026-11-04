"use client";

import Link from "next/link";
import { QuotedHoursReport } from "@/app/components/quoted-hours-report";
import { buildWireEstimate, roundedWireFeet, type WireRow } from "@/app/lib/wire-estimate";
import { WireEstimateReport } from "@/app/components/wire-estimate-report";
import { Fragment, FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { canEdit, canManageMembers, canUpdateDeviceStatus, canViewPricing, roleDetails, type ProjectRole } from "@/app/lib/access";
import { ProjectEstimate } from "@/app/components/project-estimate";
import { deviceTypes, systems } from "@/app/lib/device-catalog";
import { PROPOSAL_STATUS_LABELS, daysSince, type ProposalSummary } from "@/app/lib/proposal-lifecycle";
import { INSTALL_STATUS_LABELS, type InstallJob } from "@/app/lib/install-jobs";
import { InstallPanel } from "./install-panel";
import { NetworkPlansTab } from "./network-plans-tab";

type ProjectPrint = { quotedHours?: number | null; id: string; name: string; fileName: string; mimeType: string; size: number; uploadedBy: string; createdAt: number; layoutJson?: string | null };
import { buildDeviceReport, type ReportGrouping } from "@/app/lib/parts-report";
type ProjectTab = "prints" | "network" | "install" | "reports" | "users";

type ProjectData = {
  project: { id: string; organizationId: string | null; name: string; siteName: string; address: string; companyName: string; status: "ACTIVE" | "STORED"; updatedAt: number; customer?: { id: string; name: string } | null };
  proposal?: ProposalSummary | null;
  installJob?: InstallJob | null;
  role: ProjectRole;
  currentUserEmail: string;
  members: { email: string; displayName: string; role: ProjectRole; addedAt: number }[];
  prints: ProjectPrint[];
};

export function ProjectClient({ projectId, initialTab = "prints" }: { projectId: string; initialTab?: ProjectTab }) {
  const [data, setData] = useState<ProjectData | null>(null);
  const [error, setError] = useState("");
  const [showUpload, setShowUpload] = useState(false);
  const [showMember, setShowMember] = useState(false);
  const [editingDetails, setEditingDetails] = useState(false);
  const [detailsSaved, setDetailsSaved] = useState(false);
  const [activeTab, setActiveTab] = useState<ProjectTab>(initialTab);
  const [networkPlanCount, setNetworkPlanCount] = useState<number | null>(null);
  const [reportGrouping, setReportGrouping] = useState<ReportGrouping>("print");
  const [exportingReport, setExportingReport] = useState(false);
  const [preparedReport, setPreparedReport] = useState<{ url: string; name: string } | null>(null);
  useEffect(() => () => { if (preparedReport) URL.revokeObjectURL(preparedReport.url); }, [preparedReport]);
  const [movingProject, setMovingProject] = useState(false);
  const [duplicatingPrint, setDuplicatingPrint] = useState("");
  const [renamingPrint, setRenamingPrint] = useState("");
  const [removingMember, setRemovingMember] = useState("");
  const [updatingMember, setUpdatingMember] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}`, { cache: "no-store" });
      const payload = await readApiPayload(response);
      if (!response.ok) throw new Error(payload.error || "Project could not be loaded.");
      setData(payload as unknown as ProjectData);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Project could not be loaded."); }
  }, [projectId]);
  useEffect(() => {
    const task = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(task);
  }, [load]);
  const reportRows = useMemo(() => buildDeviceReport(data?.prints || [], reportGrouping, deviceTypes, systems), [data?.prints, reportGrouping]);
  const partRows = useMemo(() => buildDeviceReport(data?.prints || [], "parts", deviceTypes, systems), [data?.prints]);
  const [estimateRefresh, setEstimateRefresh] = useState(0);
  const reportTotals = useMemo(() => ({
    devices: reportRows.reduce((total, row) => total + row.count, 0),
    types: new Set(reportRows.map((row) => `${row.system}:${row.device}`)).size,
    prints: new Set(reportRows.flatMap((row) => row.sheets.map((sheet) => sheet.id))).size,
  }), [reportRows]);

  async function duplicatePrint(print: ProjectPrint) {
    if (duplicatingPrint || !data || !canEdit(data.role)) return;
    const name = window.prompt("Name the duplicate print. Devices, scale, notes, and photos will be copied and can be edited independently.", `${print.name.slice(0, 113)} (copy)`);
    if (name === null) return;
    if (!name.trim() || name.trim().length > 120) { setError("Enter a print name of 1–120 characters."); return; }
    setDuplicatingPrint(print.id); setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/prints/${print.id}/duplicate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.trim() }) });
      const payload = await readApiPayload(response);
      if (!response.ok) throw new Error(payload.error || "Print could not be duplicated.");
      const copy = payload.print as { id?: string } | undefined;
      if (!copy?.id) throw new Error("The duplicate could not be opened. Refresh the print list.");
      window.location.href = `/projects/${projectId}/prints/${copy.id}`;
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Print could not be duplicated."); setDuplicatingPrint(""); }
  }

  async function removeProject() {
    if (!data || !confirm(`Delete “${data.project.name}”? This cannot be undone.`)) return;
    const response = await fetch(`/api/projects/${projectId}`, { method: "DELETE" });
    const payload = await readApiPayload(response);
    if (!response.ok) { setError(payload.error || "Project could not be deleted."); return; }
    window.location.href = "/dashboard";
  }

  async function moveProject() {
    if (!data || movingProject) return;
    const status = data.project.status === "STORED" ? "ACTIVE" : "STORED";
    setMovingProject(true); setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }) });
      const payload = await readApiPayload(response);
      if (!response.ok) throw new Error(payload.error || "Project could not be moved.");
      const changed = payload.project && typeof payload.project === "object" ? payload.project as { updatedAt?: unknown } : null;
      setData((current) => current ? { ...current, project: { ...current.project, status, updatedAt: typeof changed?.updatedAt === "number" ? changed.updatedAt : Date.now() } } : current);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Project could not be moved."); }
    finally { setMovingProject(false); }
  }

  async function removeMember(member: ProjectData["members"][number]) {
    if (!data || removingMember) return;
    const scope = data.project.organizationId ? "this company workspace and all of its projects" : "this project";
    if (!confirm(`Remove ${member.displayName || member.email} from ${scope}?`)) return;
    setRemovingMember(member.email); setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/members?email=${encodeURIComponent(member.email)}`, { method: "DELETE" });
      const payload = await readApiPayload(response);
      if (!response.ok) throw new Error(payload.error || "User could not be removed.");
      setData((current) => current ? { ...current, members: current.members.filter((item) => item.email !== member.email) } : current);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "User could not be removed."); }
    finally { setRemovingMember(""); }
  }

  async function updateMemberRole(member: ProjectData["members"][number], nextRole: ProjectRole) {
    if (!data || updatingMember || nextRole === member.role) return;
    setUpdatingMember(member.email); setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/members`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: member.email, role: nextRole }) });
      const payload = await readApiPayload(response);
      if (!response.ok) throw new Error(payload.error || "The user level could not be changed.");
      setData((current) => current ? { ...current, members: current.members.map((item) => item.email === member.email ? { ...item, role: nextRole } : item) } : current);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The user level could not be changed."); }
    finally { setUpdatingMember(""); }
  }

  async function downloadReportPdf() {
    if (!data || exportingReport || !data.prints.length) return;
    setExportingReport(true); setError("");
    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: "letter", compress: true });
      const pageWidth = pdf.internal.pageSize.getWidth(), pageHeight = pdf.internal.pageSize.getHeight(), margin = 30;
      const columns = [
        { label: "SYSTEM", width: 68 }, { label: "DEVICE", width: 128 }, { label: "MANUFACTURER", width: 100 },
        { label: "MODEL", width: 116 }, { label: "QTY", width: 36 }, { label: "PAGE / LOCATION / DOOR / DEVICE", width: pageWidth - margin * 2 - 448 },
      ];
      const pdfRows = reportRows.flatMap((row) => {
        const detailLines = row.sheets.flatMap((sheet) => {
          const labels = sheet.labels.length ? sheet.labels : ["No device IDs"];
          const chunks = chunkItems(labels, 2);
          return chunks.map((chunk, index) => `${index === 0 ? `${sheet.name}: ` : ""}${chunk.join(", ")}`);
        });
        return (detailLines.length ? detailLines : ["No print details"]).map((details, index) => ({
          group: row.group, groupKey: row.groupKey, system: index === 0 ? row.system : "", device: index === 0 ? `${row.device}\n${row.deviceType}` : "",
          manufacturer: index === 0 ? row.manufacturer : "", model: index === 0 ? row.model : "", quantity: index === 0 ? String(row.count) : "", details,
        }));
      });
      let y = 0;
      const drawPageHeader = (continued = false) => {
        pdf.setTextColor(10, 49, 83); pdf.setFont("helvetica", "bold"); pdf.setFontSize(continued ? 15 : 19); pdf.text("LOWVOLT STUDIO · PARTS REPORT", margin, continued ? 27 : 31);
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(9); pdf.setTextColor(75, 96, 114);
        pdf.text(`${data.project.name} · ${data.project.siteName || "Unnamed site"}${data.project.address ? ` · ${data.project.address}` : ""}`, margin, continued ? 43 : 49);
        if (!continued) {
          pdf.setFillColor(239, 248, 255); pdf.roundedRect(margin, 60, pageWidth - margin * 2, 28, 4, 4, "F");
          pdf.setFont("helvetica", "bold"); pdf.setTextColor(18, 86, 139); pdf.text(`${reportTotals.devices} TOTAL PARTS`, margin + 12, 78); pdf.text(`${reportTotals.types} PART TYPES`, margin + 150, 78); pdf.text(`${reportTotals.prints} PRINTS`, margin + 280, 78);
        }
        y = continued ? 54 : 98;
        pdf.setFillColor(10, 49, 83); pdf.rect(margin, y, pageWidth - margin * 2, 20, "F");
        pdf.setTextColor(255, 255, 255); pdf.setFont("helvetica", "bold"); pdf.setFontSize(7);
        let x = margin;
        for (const column of columns) { pdf.text(column.label, x + 5, y + 13); x += column.width; }
        y += 20;
      };
      drawPageHeader();
      let previousGroup = "";
      for (const row of pdfRows) {
        const values = [row.system, row.device, row.manufacturer, row.model, row.quantity, row.details];
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(8);
        const lines = values.map((value, index) => pdf.splitTextToSize(value || " ", columns[index].width - 10) as string[]);
        const rowHeight = Math.max(24, Math.max(...lines.map((value) => value.length)) * 9 + 8);
        pdf.setFont("helvetica", "bold"); pdf.setFontSize(9);
        const groupLines = pdf.splitTextToSize(row.group, pageWidth - margin * 2 - 16) as string[];
        const groupHeight = groupLines.length * 11 + 12;
        let newGroup = reportGrouping !== "parts" && previousGroup !== row.groupKey;
        if (y + rowHeight + (newGroup ? groupHeight : 0) > pageHeight - 28) { pdf.addPage(); drawPageHeader(true); newGroup = reportGrouping !== "parts"; }
        if (newGroup) { pdf.setFillColor(230,240,250); pdf.rect(margin,y,pageWidth-margin*2,groupHeight,"F"); pdf.setFont("helvetica","bold"); pdf.setFontSize(9); pdf.setTextColor(10,49,83); pdf.text(groupLines,margin+8,y+13); y += groupHeight; }
        previousGroup = row.groupKey;
        pdf.setDrawColor(221, 230, 237); pdf.setLineWidth(.5); pdf.line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);
        let x = margin;
        for (let index = 0; index < columns.length; index += 1) {
          pdf.setTextColor(index === 0 ? 18 : 45, index === 0 ? 104 : 67, index === 0 ? 170 : 86); pdf.setFont("helvetica", index === 1 || index === 4 ? "bold" : "normal"); pdf.setFontSize(8);
          pdf.text(lines[index], x + 5, y + 13, { lineHeightFactor: 1.12 }); x += columns[index].width;
        }
        y += rowHeight;
      }
      pdf.addPage(); y = 35;
      const writeReportText = (text: string, bold = false) => {
        pdf.setFont("helvetica", bold ? "bold" : "normal"); pdf.setFontSize(bold ? 13 : 10); pdf.setTextColor(10,49,83);
        for (const line of pdf.splitTextToSize(text, pageWidth - margin * 2) as string[]) {
          if (y > pageHeight - 35) { pdf.addPage(); y = 35; }
          pdf.text(line, margin, y); y += 17;
        }
      };
      writeReportText("QUOTED LABOR HOURS BY PRINT", true);
      writeReportText(data.project.name);
      for (const print of data.prints) writeReportText(`${print.name}: ${print.quotedHours == null ? "Not entered" : `${print.quotedHours.toLocaleString(undefined, { maximumFractionDigits: 2 })} hours`}`);
      const totalHours = data.prints.reduce((sum, print) => sum + (print.quotedHours ?? 0), 0);
      const missingHours = data.prints.filter(print => print.quotedHours == null).length;
      writeReportText(`Total quoted labor: ${totalHours.toLocaleString(undefined, { maximumFractionDigits: 2 })} hours`, true);
      if (missingHours) writeReportText(`${missingHours} prints have no quoted hours entered yet.`);
      pdf.addPage(); y = 35;
      const wireEstimate = buildWireEstimate(data.prints);
      const feet = (value: number) => value.toLocaleString(undefined, { maximumFractionDigits: 1 });
      const writeWireRow = (row: WireRow) => writeReportText(`${row.type}: ${row.devices} devices / ${row.runs} cable runs | Base ${feet(row.base)} ft + overage ${feet(row.total - row.base)} ft | Total ${roundedWireFeet(row.total).toLocaleString()} ft`);
      writeReportText("WIRE ESTIMATES", true);
      writeReportText(data.project.name);
      writeReportText("Includes all pages and door-package devices. Base footage includes cable runs and device quantities. Each device's saved overage percentage is applied.");
      writeReportText("Totals round up to whole feet per wire type after summing. Rounded print totals may differ slightly from the rounded project total.");
      writeReportText("Wire totals include devices with complete wire estimates only.");
      y += 10; writeReportText("PROJECT TOTALS BY WIRE TYPE", true);
      if (wireEstimate.totals.length) wireEstimate.totals.forEach(writeWireRow);
      else writeReportText("No complete wire estimates entered yet.");
      y += 10; writeReportText("WIRE BY PRINT", true);
      for (const print of data.prints) {
        y += 8; writeReportText(print.name, true);
        const rows = wireEstimate.rows.filter(row => row.printId === print.id);
        if (rows.length) rows.forEach(writeWireRow);
        else writeReportText("No complete wire estimates entered for this print.");
      }
      const pages = pdf.getNumberOfPages();
      for (let page = 1; page <= pages; page += 1) { pdf.setPage(page); pdf.setFont("helvetica", "normal"); pdf.setFontSize(7); pdf.setTextColor(110, 126, 140); pdf.text(`Generated ${new Date().toLocaleDateString()} · Page ${page} of ${pages}`, pageWidth - margin, pageHeight - 12, { align: "right" }); }
      pdf.setProperties({ title: `${data.project.name} Device Report`, subject: "Parts, quoted labor hours, and wire estimates by print" });
      const fileName = `${data.project.name || "project"}-device-report`.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "device-report";
      const name = `${fileName}.pdf`;
      const url = URL.createObjectURL(pdf.output("blob"));
      setPreparedReport({ url, name });
      const link = document.createElement("a");
      link.href = url; link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (cause) { setError(cause instanceof Error ? `Report PDF could not be created: ${cause.message}` : "Report PDF could not be created."); }
    finally { setExportingReport(false); }
  }

  if (!data) return <div className="app-main"><Link className="detail-back" href="/dashboard">← Home</Link>{error ? <div className="error-banner">{error}</div> : <div className="loading-line" />}</div>;

  const { project, role, currentUserEmail, members, prints } = data;
  const priced = Boolean(project.organizationId) && canViewPricing(role);
  return <div className="app-main">
    <Link className="detail-back" href="/dashboard">← Home</Link>
    <div className="job-head">
      <div className="job-tags">
        {data.proposal?.number && <span className="job-number">{data.proposal.number}</span>}
        {priced && <span className="proposal-chip" data-status={data.proposal?.status ?? "NONE"}>{data.proposal ? PROPOSAL_STATUS_LABELS[data.proposal.status] : "No proposal yet"}</span>}
        {data.installJob && <button type="button" className="install-chip install-chip-link" data-status={data.installJob.status} onClick={() => setActiveTab("install")}>{data.installJob.number} · {INSTALL_STATUS_LABELS[data.installJob.status]}</button>}
        {project.status === "STORED" && <span className="proposal-chip">Stored</span>}
      </div>
      <h1 className="page-title">{project.name}</h1>
      <p className="page-subtitle">{project.customer ? <Link href="/customers" className="job-customer">{project.customer.name}</Link> : "No customer"}{` · ${project.siteName || "Unnamed site"}`}{project.address ? ` · ${project.address}` : ""}</p>
      <div className="detail-meta"><span>▤ {prints.length} prints</span><span>● {members.length} users</span><span>Updated {new Date(project.updatedAt).toLocaleDateString()}</span></div>
      <div className="job-actions">
        {priced && <Link className="action-button" href={`/projects/${projectId}/proposal`}>{data.proposal ? "Open proposal" : "Start proposal"}</Link>}
        {canEdit(role) && <button className={`action-button${priced ? " secondary" : ""}`} onClick={() => setShowUpload(true)}>＋ Upload print</button>}
        {canEdit(role) && <details className="job-more">
          <summary className="action-button secondary">More</summary>
          <div className="job-more-menu">
            <button type="button" aria-expanded={editingDetails} onClick={(event) => { (event.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open"); setEditingDetails(true); setDetailsSaved(false); }}>Edit project</button>
            <button type="button" disabled={movingProject} onClick={(event) => { (event.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open"); void moveProject(); }}>{movingProject ? "Moving…" : project.status === "STORED" ? "Restore to active" : "Move to stored"}</button>
            {role === "OWNER" && <button type="button" className="danger" onClick={removeProject}>Delete project</button>}
          </div>
        </details>}
      </div>
    </div>
    {priced && <Link className="job-proposal" href={`/projects/${projectId}/proposal`} data-status={data.proposal?.status ?? "NONE"}>
      <span><b>{data.proposal ? `Proposal ${data.proposal.number}` : "Proposal"}</b><small>{proposalNextStep(data.proposal)}</small></span>
      <span className="job-proposal-total">{data.proposal?.total != null ? data.proposal.total.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }) : ""}<i aria-hidden="true">→</i></span>
    </Link>}
    {error && <div className="error-banner">{error}</div>}

    {detailsSaved && <p role="status">Project information saved.</p>}
    {editingDetails && canEdit(role) && <ProjectDetailsForm project={project} onCancel={() => setEditingDetails(false)} onSaved={changes => { setData(current => current ? { ...current, project: { ...current.project, ...changes } } : current); setEditingDetails(false); setDetailsSaved(true); }} />}

    <nav className="project-tabs" role="tablist" aria-label="Project sections">
      <button type="button" role="tab" aria-selected={activeTab === "prints"} className={activeTab === "prints" ? "active" : ""} onClick={() => setActiveTab("prints")}>Plans <span>{prints.length}</span></button>
      <button type="button" role="tab" aria-selected={activeTab === "network"} className={activeTab === "network" ? "active" : ""} onClick={() => setActiveTab("network")}>Network <span>{networkPlanCount ?? "—"}</span></button>
      <button type="button" role="tab" aria-selected={activeTab === "install"} className={activeTab === "install" ? "active" : ""} onClick={() => { setActiveTab("install"); void load(); }}>Install <span>{data.installJob ? INSTALL_STATUS_LABELS[data.installJob.status] : "—"}</span></button>
      <button type="button" role="tab" aria-selected={activeTab === "reports"} className={activeTab === "reports" ? "active" : ""} onClick={() => { setActiveTab("reports"); setEstimateRefresh(value => value + 1); void load(); }}>Parts &amp; reports <span>{reportTotals.devices}</span></button>
      <button type="button" role="tab" aria-selected={activeTab === "users"} className={activeTab === "users" ? "active" : ""} onClick={() => setActiveTab("users")}>Team <span>{members.length}</span></button>
    </nav>

    <div className="project-tab-panel">
      {activeTab === "prints" && <section className="panel">
        <div className="panel-head"><div><h2>Project prints</h2></div>{canEdit(role) && <button className="action-button secondary" onClick={() => setShowUpload(true)}>Add print</button>}</div>
        {prints.length ? <div className="print-list">{prints.map((print) => <div className="print-row" key={print.id}><div className="file-icon">{print.mimeType === "application/pdf" ? "PDF" : "IMG"}</div><div>{renamingPrint === print.id ? <RenamePrintForm projectId={projectId} print={print} onCancel={() => setRenamingPrint("")} onSaved={(name, updatedAt) => { setData(current => current ? { ...current, project: { ...current.project, updatedAt }, prints: current.prints.map(item => item.id === print.id ? { ...item, name } : item) } : current); setRenamingPrint(""); }} /> : <strong>{print.name}</strong>}<span>{print.fileName} · {formatBytes(print.size)}</span></div><div><Link className="print-open" href={`/projects/${projectId}/prints/${print.id}`}>Open in Studio</Link>{canEdit(role) && <button type="button" className="print-duplicate" onClick={() => setRenamingPrint(print.id)} disabled={!!renamingPrint || !!duplicatingPrint} aria-label={`Rename print ${print.name}`}>Rename</button>}{canEdit(role) && <button type="button" className="print-duplicate" disabled={!!duplicatingPrint} onClick={() => void duplicatePrint(print)} aria-label={`Duplicate print ${print.name}`}>{duplicatingPrint === print.id ? "Duplicating…" : "Duplicate print"}</button>}<span className="print-status">Ready</span><span>{new Date(print.createdAt).toLocaleDateString()}</span></div></div>)}</div> : <div className="panel-empty"><b>No prints uploaded yet</b>Add the first plan sheet for this site.</div>}
      </section>}

      {activeTab === "reports" && data.project.organizationId && canViewPricing(role) && <ProjectEstimate organizationId={data.project.organizationId} rows={partRows} refreshKey={estimateRefresh} />}
      {activeTab === "reports" && <section className="panel report-panel">
        <div className="panel-head"><div><h2>Parts report</h2></div><button type="button" className="action-button secondary report-download" onClick={() => void downloadReportPdf()} disabled={exportingReport || !prints.length}>{exportingReport ? "Preparing PDF…" : "↓ Download report PDF"}</button></div>
        {preparedReport && <p role="status">Your report is ready. <a href={preparedReport.url} download={preparedReport.name}>Download prepared PDF</a></p>}
        <div className="report-group-controls"><label>Group by <select value={reportGrouping} onChange={event => setReportGrouping(event.target.value as ReportGrouping)}><option value="print">Print</option><option value="door">Door package</option><option value="location">Location</option><option value="parts">Part / model</option></select></label><button type="button" className="action-button secondary" onClick={() => void load()}>Refresh report</button><p>{reportGrouping === "print" ? "Parts are totaled separately for each print, including all pages and door packages." : "Set a location name on a device or door package in the print editor. Unspecified parts remain visible."}</p></div>
        <div className="report-summary">
          <div><span>Total parts</span><strong>{reportTotals.devices}</strong></div>
          <div><span>Part types</span><strong>{reportTotals.types}</strong></div>
          <div><span>Prints represented</span><strong>{reportTotals.prints}</strong></div>
        </div>
        {reportRows.length ? <div className="report-table-wrap"><table className="report-table">
          <thead><tr><th>System</th><th>Part description</th><th>Manufacturer</th><th>Model / part number</th><th>Qty</th><th>Page, location &amp; door details</th></tr></thead>
          <tbody>{reportRows.map((row, index) => <Fragment key={row.key}>{reportGrouping !== "parts" && (index === 0 || reportRows[index - 1].groupKey !== row.groupKey) && <tr className="report-group-heading"><th colSpan={6}>{row.group}</th></tr>}<tr>
            <td><span className="report-system">{row.system}</span></td>
            <td><strong>{row.device}</strong><small>{row.deviceType}</small></td>
            <td>{row.manufacturer}</td>
            <td>{row.model}</td>
            <td><b className="report-count">{row.count}</b></td>
            <td><div className="report-details">{row.sheets.map((sheet) => <div key={sheet.id}><Link href={`/projects/${projectId}/prints/${sheet.id}`}>{sheet.name}</Link><span>{formatReportLabels(sheet.labels)}</span></div>)}</div></td>
          </tr></Fragment>)}</tbody>
        </table></div> : <div className="panel-empty"><b>No devices to report yet</b>Place devices on a project print and they will appear here automatically.</div>}
      </section>}

      {activeTab === "reports" && <QuotedHoursReport projectId={projectId} prints={prints} editable={canEdit(role)} onSaved={(id, quotedHours, updatedAt) => setData(current => current ? { ...current, project: { ...current.project, updatedAt }, prints: current.prints.map(print => print.id === id ? { ...print, quotedHours } : print) } : current)} />}
      {activeTab === "reports" && <WireEstimateReport projectId={projectId} projectName={project.name} prints={prints} />}

      {activeTab === "network" && <NetworkPlansTab projectId={projectId} onCount={setNetworkPlanCount} />}
      {activeTab === "install" && <InstallPanel key={data.installJob?.id || "none"} projectId={projectId} projectName={project.name} installJob={data.installJob ?? null} canManage={canEdit(role)} canUpdate={canUpdateDeviceStatus(role)} members={members} prints={prints} partRows={partRows} onJobChanged={(installJob) => setData(current => current ? { ...current, installJob } : current)} />}
      {activeTab === "users" && <section className="panel">
        <div className="panel-head"><div><h2>Team</h2></div>{canManageMembers(role) && <button className="action-button secondary" onClick={() => setShowMember(true)}>Add workspace user</button>}</div>
        <div className="member-list">{members.map((member) => { const canEditRole = canManageMembers(role) && member.role !== "OWNER" && member.email !== currentUserEmail && (role === "OWNER" || member.role !== "ADMIN"); const canRemove = canEditRole; return <div className="member-row" key={member.email}><span className="avatar">{initials(member.displayName)}</span><div><strong>{member.displayName}</strong><span>{member.email}</span></div><div className="member-actions">{canEditRole ? <select className="member-role-select" aria-label={`User level for ${member.displayName || member.email}`} value={member.role} disabled={updatingMember === member.email} onChange={(event) => void updateMemberRole(member, event.target.value as ProjectRole)}>{editableRoleOptions(role).map((option) => <option key={option} value={option}>{roleDetails[option].label}</option>)}</select> : <span className="member-role">{roleDetails[member.role].label}</span>}{canRemove && <button type="button" className="danger-link" disabled={removingMember === member.email || updatingMember === member.email} onClick={() => void removeMember(member)}>{removingMember === member.email ? "Removing…" : "Remove"}</button>}</div></div>; })}</div>
      </section>}
    </div>

    {showUpload && <UploadModal projectId={projectId} projectAddress={project.address} onClose={() => setShowUpload(false)} onUploaded={(printId) => { window.location.href = `/projects/${projectId}/prints/${printId}?setup=1`; }} />}
    {showMember && <MemberModal projectId={projectId} currentRole={role} onClose={() => setShowMember(false)} onAdded={() => { setShowMember(false); void load(); }} />}
  </div>;
}

function RenamePrintForm({ projectId, print, onCancel, onSaved }: { projectId: string; print: ProjectPrint; onCancel: () => void; onSaved: (name: string, updatedAt: number) => void }) {
  const [name, setName] = useState(print.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!name.trim()) { setError("Print name is required."); return; }
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/prints/${print.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: name.trim() }) });
      const payload = await readApiPayload(response);
      if (!response.ok) throw new Error(payload.error || "Print name could not be saved.");
      onSaved((payload.print as { name: string }).name, payload.updatedAt as number);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Print name could not be saved."); }
    finally { setSaving(false); }
  }
  return <form onSubmit={submit} className="print-rename-form">
    <label htmlFor={`rename-${print.id}`}>Print name</label>
    <input id={`rename-${print.id}`} value={name} onChange={event => setName(event.target.value)} required maxLength={120} disabled={saving} autoFocus />
    <div><button type="submit" className="print-duplicate" disabled={saving}>{saving ? "Saving…" : "Save"}</button><button type="button" className="print-duplicate" onClick={onCancel} disabled={saving}>Cancel</button></div>
    {error && <p role="alert" className="error-banner">{error}</p>}
  </form>;
}

type ProjectDetails = Pick<ProjectData["project"], "name" | "siteName" | "address" | "companyName" | "updatedAt">;
function ProjectDetailsForm({ project, onCancel, onSaved }: { project: ProjectData["project"]; onCancel: () => void; onSaved: (details: ProjectDetails) => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const form = new FormData(event.currentTarget);
    const details = { name: String(form.get("name") || "").trim(), siteName: String(form.get("siteName") || "").trim(), address: String(form.get("address") || "").trim(), companyName: String(form.get("companyName") || "").trim() };
    if (!details.name) { setError("Project name is required."); return; }
    setSaving(true); setError("");
    try {
      const response = await fetch(`/api/projects/${project.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ details }) });
      const payload = await readApiPayload(response);
      if (!response.ok) throw new Error(payload.error || "Project information could not be saved.");
      onSaved(payload.project as ProjectDetails);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Project information could not be saved."); }
    finally { setSaving(false); }
  }
  return <section className="panel project-details-editor" aria-labelledby="project-details-title"><form onSubmit={submit}>
    <div className="panel-head"><div><h2 id="project-details-title">Edit project information</h2></div></div>
    <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0 }}><div className="form-grid">
      <div className="form-field"><label htmlFor="edit-project-name">Project name *</label><input id="edit-project-name" name="name" required maxLength={100} defaultValue={project.name} autoFocus /></div>
      <div className="form-field"><label htmlFor="edit-site-name">Site name</label><input id="edit-site-name" name="siteName" maxLength={120} defaultValue={project.siteName} /></div>
      <div className="form-field full"><label htmlFor="edit-site-address">Site address</label><input id="edit-site-address" name="address" maxLength={220} defaultValue={project.address} /></div>
      <div className="form-field full"><label htmlFor="edit-company-name">Company name</label><input id="edit-company-name" name="companyName" maxLength={120} defaultValue={project.companyName} /></div>
    </div></fieldset>
    {error && <div className="error-banner" role="alert" style={{ margin: "0 24px" }}>{error}</div>}
    <div className="modal-actions"><button type="button" className="action-button secondary" disabled={saving} onClick={onCancel}>Cancel</button><button type="submit" className="action-button" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button></div>
  </form></section>;
}

function UploadModal({ projectId, projectAddress, onClose, onUploaded }: { projectId: string; projectAddress: string; onClose: () => void; onUploaded: (printId: string) => void }) {
  const [mode, setMode] = useState<"file" | "satellite">("file");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [address, setAddress] = useState(projectAddress);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setProgress(0);
    const form = new FormData(event.currentTarget);
    let uploadedPrintId = "";
    try {
      {
        const file = form.get("file");
        if (!(file instanceof File) || file.size < 1) throw new Error(mode === "satellite" ? "Choose the saved satellite snapshot." : "Choose a blueprint file.");
        if (file.size > 50 * 1024 * 1024) throw new Error("Prints must be 50 MB or smaller.");
        const initResponse = await fetch(`/api/projects/${projectId}/prints/chunks`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ fileName: file.name, mimeType: file.type, size: file.size }) });
        const init = await readApiPayload(initResponse);
        if (!initResponse.ok) throw new Error(init.error || "The upload could not start.");
        if (typeof init.uploadId !== "string") throw new Error("The upload session could not be created.");
        const chunkSize = Number(init.chunkSize);
        const chunkCount = Math.ceil(file.size / chunkSize);
        let completed = 0;
        for (let start = 0; start < chunkCount; start += 3) {
          const group = Array.from({ length: Math.min(3, chunkCount - start) }, (_, offset) => start + offset);
          await Promise.all(group.map(async (partNumber) => {
            const chunk = file.slice(partNumber * chunkSize, Math.min(file.size, (partNumber + 1) * chunkSize));
            const response = await fetch(`/api/projects/${projectId}/prints/chunks?uploadId=${encodeURIComponent(init.uploadId)}&partNumber=${partNumber}`, { method: "PUT", headers: { "content-type": "application/octet-stream" }, body: chunk });
            const payload = await readApiPayload(response);
            if (!response.ok) throw new Error(payload.error || `Upload stopped at part ${partNumber + 1}.`);
            completed += 1; setProgress(Math.round((completed / chunkCount) * 95));
          }));
        }
        const completeResponse = await fetch(`/api/projects/${projectId}/prints/complete`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ uploadId: init.uploadId, name: form.get("name"), fileName: file.name, mimeType: file.type, size: file.size, chunkCount }) });
        const complete = await readApiPayload(completeResponse);
        if (!completeResponse.ok) throw new Error(complete.error || "The upload could not be finalized.");
        uploadedPrintId = init.uploadId;
        setProgress(100);
      }
      onUploaded(uploadedPrintId);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Print could not be added."); setSaving(false); }
  }

  const earthUrl = `https://earth.google.com/web/search/${encodeURIComponent(address || projectAddress || "")}`;
  return <div className="modal-backdrop" onMouseDown={(event) => { if(event.target===event.currentTarget && !saving) onClose(); }}><form className="modal upload-modal" onSubmit={submit}>
    <div className="modal-head"><div><p className="page-kicker">New sheet</p><h2>Add a project print</h2></div><button type="button" className="icon-button" onClick={onClose} disabled={saving}>×</button></div>
    <div className="source-tabs" role="tablist"><button type="button" className={mode === "file" ? "active" : ""} onClick={() => { setMode("file"); setError(""); }}>Upload blueprint</button><button type="button" className={mode === "satellite" ? "active" : ""} onClick={() => { setMode("satellite"); setError(""); }}>Satellite address</button></div>
    <div className="form-grid">
      <div className="form-field full"><label htmlFor="print-name">Print name</label><input id="print-name" name="name" placeholder={mode === "file" ? "First floor security plan" : "Satellite site plan"} /></div>
      {mode === "file" ? <div className="form-field full"><label htmlFor="print-file">Blueprint file *</label><input id="print-file" name="file" type="file" accept="application/pdf,image/png,image/jpeg,image/webp" required /><small>PDF, PNG, JPG, or WebP up to 50 MB. Large plans upload in protected parts.</small></div> : <>
        <div className="form-field full"><label htmlFor="satellite-address">Site address *</label><input id="satellite-address" name="address" value={address} onChange={(event) => setAddress(event.target.value)} required placeholder="Street, city, state, ZIP" /></div>
        <div className="earth-workflow full"><div><strong>1. Choose the view in Google Earth</strong><p>Open the address, position the site, then use Save Image or your screenshot tool.</p></div><a className="action-button secondary" href={earthUrl} target="_blank" rel="noreferrer">Open in Google Earth ↗</a></div>
        <div className="form-field full"><label htmlFor="satellite-file">2. Select the saved snapshot *</label><input id="satellite-file" name="file" type="file" accept="image/png,image/jpeg,image/webp" required /><small>The saved Google Earth image becomes a project print and keeps its original quality.</small></div>
        <p className="map-note full">Keep the Google imagery attribution visible when using the snapshot on a blueprint sheet.</p>
      </>}
      {saving && <div className="upload-progress full"><div><span>Uploading securely…</span><b>{progress}%</b></div><progress value={progress} max="100" /></div>}
    </div>
    {error && <div className="error-banner" style={{margin:"0 24px"}}>{error}</div>}
    <div className="modal-actions"><button type="button" className="action-button secondary" onClick={onClose} disabled={saving}>Cancel</button><button className="action-button" disabled={saving}>{saving ? `Uploading ${progress}%` : (mode === "file" ? "Upload print" : "Upload satellite snapshot")}</button></div>
  </form></div>;
}

function MemberModal({ projectId, currentRole, onClose, onAdded }: { projectId: string; currentRole: ProjectRole; onClose: () => void; onAdded: () => void }) {
  const [saving, setSaving] = useState(false); const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setSaving(true); setError(""); const form = new FormData(event.currentTarget); try { const response = await fetch(`/api/projects/${projectId}/members`, { method: "POST", headers: {"content-type":"application/json"}, body: JSON.stringify(Object.fromEntries(form)) }); const payload = await readApiPayload(response); if (!response.ok) throw new Error(payload.error || "User could not be added."); onAdded(); } catch (cause) { setError(cause instanceof Error ? cause.message : "User could not be added."); setSaving(false); } }
  return <div className="modal-backdrop" onMouseDown={(event) => { if(event.target===event.currentTarget) onClose(); }}><form className="modal" onSubmit={submit}><div className="modal-head"><div><p className="page-kicker">Company workspace access</p><h2>Add a workspace user</h2></div><button type="button" className="icon-button" onClick={onClose}>×</button></div><div className="form-grid"><div className="form-field full"><label htmlFor="member-email">User email *</label><input id="member-email" name="email" type="email" required placeholder="name@company.com" /><small>Their access activates when they create an account with this email.</small></div><div className="form-field full"><label htmlFor="member-role">Workspace role</label><select id="member-role" name="role" defaultValue="VIEWER">{currentRole === "OWNER" && <option value="ADMIN">Admin</option>}<option value="DESIGNER">Designer</option><option value="TECHNICIAN">Technician</option><option value="VIEWER">Viewer</option></select></div></div>{error && <div className="error-banner" style={{margin:"0 24px"}}>{error}</div>}<div className="modal-actions"><button type="button" className="action-button secondary" onClick={onClose}>Cancel</button><button className="action-button" disabled={saving}>{saving ? "Adding…" : "Add workspace user"}</button></div></form></div>;
}

function initials(name: string) { return name.split(/\s+|@/).slice(0,2).map((part) => part[0]).join("").toUpperCase(); }
function editableRoleOptions(currentRole: ProjectRole): ProjectRole[] { return currentRole === "OWNER" ? ["ADMIN", "DESIGNER", "TECHNICIAN", "VIEWER"] : ["DESIGNER", "TECHNICIAN", "VIEWER"]; }
function formatBytes(bytes: number) { if (bytes < 1024*1024) return `${Math.max(1,Math.round(bytes/1024))} KB`; return `${(bytes/1024/1024).toFixed(1)} MB`; }
function formatReportLabels(labels: string[]) { const shown = labels.slice(0, 10).join(", "); return labels.length > 10 ? `${shown} +${labels.length - 10} more` : shown || "No device IDs"; }
function chunkItems<T>(items: T[], size: number) { return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size)); }


type ApiPayload = { error?: string; uploadId?: string; chunkSize?: number; [key: string]: unknown };

async function readApiPayload(response: Response): Promise<ApiPayload> {
  const text = await response.text();
  if (!text) return {};
  try { return JSON.parse(text) as ApiPayload; }
  catch {
    if (response.status === 413 || text.toLowerCase().includes("payload too large")) return { error: "One upload part was rejected as too large. Please retry the print." };
    return { error: text.slice(0, 220) || "The server returned an unreadable response." };
  }
}

/** One line telling the office what to do next with this job's proposal. */
function proposalNextStep(proposal: ProposalSummary | null | undefined) {
  if (!proposal) return "Not started. Place devices on the plans, then build the proposal.";
  if (proposal.status === "DRAFT") return proposal.revision ? `Revision ${proposal.revision} draft. Finish it and mark it as sent.` : "Draft. Finish it and mark it as sent.";
  if (proposal.status === "SENT") {
    const days = proposal.sentAt ? daysSince(proposal.sentAt) : 0;
    return `Sent ${days === 0 ? "today" : `${days} day${days === 1 ? "" : "s"} ago`}. Waiting on the customer.${days >= 14 ? " Time to follow up." : ""}`;
  }
  if (proposal.status === "APPROVED") return "Approved by the customer.";
  if (proposal.status === "EXPIRED") return "No answer in 30 days, so the job was archived. Open the proposal to reopen or re-bid.";
  return "Declined. Create a revision to re-bid.";
}
