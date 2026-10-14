"use client";

import Image from "next/image";
import { deviceQuantity } from "@/app/lib/device-quantity";
import { DeviceWireFields } from "@/app/components/device-wire-fields";
import { usePageItems } from "@/app/lib/use-page-items";
import { itemPage, pageItems, pageSetupJson } from "@/app/lib/print-pages";
import { templateDevice, instantiatePackageDevices, type Placement, type DoorPackageTemplate } from "@/app/lib/door-package-templates";
import { CameraPreview } from "@/app/components/camera-preview";
import Link from "next/link";
import { MouseEvent as ReactMouseEvent, DragEvent as ReactDragEvent, PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { PrintDocumentPanel, type PrintDocument, type PrintDocumentKind } from "./print-document-panel";
import { AiAssistPanel } from "./ai-assist-panel";
import { imageForAi } from "@/app/lib/ai-document-text";
import { AI_MAX_PRINT_TEXT, placementsFromSuggestions, type AiPrintText, type AiSuggestion } from "@/app/lib/ai-takeoff";
import { deviceTypes, libraryDeviceTypes, findDeviceSubtype, productPhotoForDevice, productsForDevice, systems, type DeviceSubtype, type DeviceType } from "@/app/lib/device-catalog";
import { DEVICE_INSTALL_STATUSES, deviceInstallStatusDetails, isDeviceInstallStatus, type DeviceInstallStatus } from "@/app/lib/device-status";

type Crop = { x: number; y: number; w: number; h: number };
type PrintSetup = { rotation: number; crop: Crop | null; pixelsPerFoot: number | null; complete: boolean };
type FovHeadNumber = 1 | 2;
type FovHead = { number: FovHeadNumber; enabled: boolean; angle: number; range: number; rotation: number; color: string };
type FovWall = { pageNumber?: number; id: string; x1: number; y1: number; x2: number; y2: number };
type LineRunPoint = { x: number; y: number };
type LineRun = { pageNumber?: number; id: string; name: string; points: LineRunPoint[]; overagePercent: number; color: string };
type DoorPackageDisplayMode = "package" | "devices";
type DoorPackage = { locationName?: string; pageNumber?: number; id: string; name: string; label: string; x: number; y: number; iconScale: number; displayMode: DoorPackageDisplayMode };
type PrintPhoto = { pageNumber?: number; id: string; printId: string; projectId: string; title: string; fileName: string; mimeType: string; size: number; targetDeviceId: string | null; x: number; y: number; uploadedBy: string; createdAt: number; updatedAt: number; url: string };
type LayoutData = { placements: Placement[]; doorPackages: DoorPackage[]; fovWalls: FovWall[]; lineRuns: LineRun[]; showFovWalls: boolean; showDeviceLabels: boolean };
type PrintView = "blueprint" | PrintDocumentKind;
type ProjectPayload = {
  error?: string;
  role?: "OWNER" | "ADMIN" | "DESIGNER" | "TECHNICIAN" | "VIEWER";
  project?: { name: string; siteName: string; address: string; companyName: string; companyLogoUrl?: string | null };
  prints?: { id: string; name: string; fileName: string; mimeType: string; setupJson?: string; layoutJson?: string; scopeOfWork?: PrintDocument | null; systemInfo?: PrintDocument | null }[];
};

const MIN_ZOOM = 100;
const MAX_ZOOM = 500;
const MIN_ICON_SCALE = 20;
const MAX_ICON_SCALE = 200;
const MIN_RENDERED_ICON_SIZE = 12;
const PDF_BASE_SCALE = 1.45;
const SHEET_MARGIN = 28;
const TITLE_BLOCK_GAP = 12;
const TITLE_BLOCK_HEIGHT = 132;
const LEGEND_COLUMNS = 3;
const LEGEND_ROW_HEIGHT = 25;
const ARCH_D_WIDTH_POINTS = 36 * 72;
const ARCH_D_HEIGHT_POINTS = 24 * 72;
const ARCH_D_MARGIN_POINTS = 18;
const FOV_PIXELS_PER_FOOT = 5;
const DEFAULT_FOV_COLOR = "#00aee8";
const DEFAULT_FOV_2_COLOR = "#8b5cf6";
const DEFAULT_LINE_RUN_OVERAGE = 25;
const LINE_RUN_COLORS = ["#e85d04", "#087cf7", "#16a36a", "#8b5cf6", "#d52a7c", "#c48a00"];
const fullCrop: Crop = { x: 0, y: 0, w: 1, h: 1 };

export function PrintEditor({ projectId, printId, userName }: { projectId: string; printId: string; userName: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const planRef = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const imageRef = useRef<ImageBitmap | null>(null);
  const panDrag = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null);
  const stagePointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchDrag = useRef<{ distance: number; zoom: number; printX: number; printY: number } | null>(null);
  const deviceDrag = useRef<{ id: string; pointerId: number; x: number; y: number; originX: number; originY: number; active: boolean } | null>(null);
  const deviceMoveFrame = useRef<number | null>(null);
  const deviceMovePoint = useRef<{ id: string; x: number; y: number } | null>(null);
  const markerDrag = useRef<{ kind: "door" | "photo"; id: string; pointerId: number; x: number; y: number; originX: number; originY: number; active: boolean; memberOrigins?: Record<string, { x: number; y: number }> } | null>(null);
  const fovDrag = useRef<{ id: string; head: FovHeadNumber; pointerId: number; origin: Partial<Placement> } | null>(null);
  // Touch bookkeeping: a second finger means pan/pinch, never a drag; a tap on an unselected item selects it.
  const activeTouches = useRef(new Set<number>());
  const touchTap = useRef<{ pointerId: number; x: number; y: number; kind: "device" | "door" | "photo"; id: string } | null>(null);
  const cropDrag = useRef<{ startX: number; startY: number; clientX: number; clientY: number } | null>(null);
  const cropFrame = useRef<number | null>(null);
  const wallDrag = useRef<{ pointerId: number; x1: number; y1: number } | null>(null);
  const layoutReady = useRef(false);
  const zoomRef = useRef(MIN_ZOOM);
  const [project, setProject] = useState<ProjectPayload["project"]>();
  const [print, setPrint] = useState<NonNullable<ProjectPayload["prints"]>[number]>();
  const [role, setRole] = useState<ProjectPayload["role"]>("VIEWER");
  const [printView, setPrintView] = useState<PrintView>("blueprint");
  const [kind, setKind] = useState<"pdf" | "image" | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [fitScale, setFitScale] = useState(1);
  const [mode, setMode] = useState<"select" | "pan" | "measure">("select");
  const [pan, setPan] = useState({ x: 48, y: 46 });
  const [baseSize, setBaseSize] = useState({ width: 900, height: 1100 });
  const [placements, setPlacements, allPlacements, setAllPlacements] = usePageItems<Placement>(pageNumber);
  const [doorPackages, setDoorPackages, allDoorPackages, setAllDoorPackages] = usePageItems<DoorPackage>(pageNumber);
  const [photos, setPhotos, allPhotos, setAllPhotos] = usePageItems<PrintPhoto>(pageNumber);
  const [allIconScale, setAllIconScale] = useState(100);
  const [fovWalls, setFovWalls, allFovWalls, setAllFovWalls] = usePageItems<FovWall>(pageNumber);
  const [lineRuns, setLineRuns, allLineRuns, setAllLineRuns] = usePageItems<LineRun>(pageNumber);
  const [lineRunDraft, setLineRunDraft] = useState<LineRun | null>(null);
  const [editingLineRunId, setEditingLineRunId] = useState<string | null>(null);
  const [showFovWalls, setShowFovWalls] = useState(true);
  const [showDeviceLabels, setShowDeviceLabels] = useState(true);
  const [drawingFovWall, setDrawingFovWall] = useState(false);
  const [wallDraft, setWallDraft] = useState<Omit<FovWall, "id"> | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDoorPackageId, setSelectedDoorPackageId] = useState<string | null>(null);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [movingMarkerId, setMovingMarkerId] = useState<string | null>(null);
  const [expandedPopoverId, setExpandedPopoverId] = useState<string | null>(null);
  const [activeFovHead, setActiveFovHead] = useState<FovHeadNumber>(1);
  const [activeSystem, setActiveSystem] = useState("access");
  const [mobileTypeId, setMobileTypeId] = useState("");
  const [search, setSearch] = useState("");
  const [draggingLibrary, setDraggingLibrary] = useState(false);
  const libraryPointer = useRef<{ pointerId: number; x: number; y: number; active: boolean; type: DeviceType; subtype: DeviceSubtype } | null>(null);
  const [customLibraryDevices, setCustomLibraryDevices] = useState<Placement[]>([]);
  const [customDeviceOpen, setCustomDeviceOpen] = useState(false);
  const [aiAssistOpen, setAiAssistOpen] = useState(false);
  // Phones: the extra tools and the device library stay folded away so the print gets the screen.
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [mobileLibraryOpen, setMobileLibraryOpen] = useState(false);
  const [customName, setCustomName] = useState("Custom Device");
  const [customAbbreviation, setCustomAbbreviation] = useState("CST");
  const [customHasFov, setCustomHasFov] = useState(false);
  const [customPhoto, setCustomPhoto] = useState("");
  const [customImageError, setCustomImageError] = useState("");
  const [packageTemplates, setPackageTemplates] = useState<DoorPackageTemplate[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templateSaving, setTemplateSaving] = useState(false);
  const [templateError, setTemplateError] = useState("");
  const [templateMessage, setTemplateMessage] = useState("");
  const [doorPackageOpen, setDoorPackageOpen] = useState(false);
  const [doorPackageName, setDoorPackageName] = useState("Single Door Package");
  const [doorPackageLabel, setDoorPackageLabel] = useState("D-01");
  const [doorPackageDisplayMode, setDoorPackageDisplayMode] = useState<DoorPackageDisplayMode>("package");
  const [photoDialogOpen, setPhotoDialogOpen] = useState(false);
  const [photoTargetDeviceId, setPhotoTargetDeviceId] = useState<string | null>(null);
  const [photoTitle, setPhotoTitle] = useState("");
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [setupJson, setSetupJson] = useState("{}");
  const savedSetup = useMemo(() => parseSetup(pageSetupJson(setupJson, pageNumber)), [setupJson, pageNumber]);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const saveRevision = useRef(0);
  const layoutSaveTimer = useRef<number | null>(null);
  const [leavingEditor, setLeavingEditor] = useState(false);
  const [setupStep, setSetupStep] = useState<"crop" | "scale" | null>(null);
  const [draftRotation, setDraftRotation] = useState(0);
  const [cropDraft, setCropDraft] = useState<Crop>(fullCrop);
  const [scalePoints, setScalePoints] = useState<{ x: number; y: number }[]>([]);
  const [scaleFeet, setScaleFeet] = useState("");
  const [savingSetup, setSavingSetup] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportPage, setExportPage] = useState(0);
  const [statusSaving, setStatusSaving] = useState("");
  const [statusError, setStatusError] = useState("");
  const [saveStatus, setSaveStatus] = useState("Saved");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const editable = role === "OWNER" || role === "ADMIN" || role === "DESIGNER";
  const loadPackageTemplates = useCallback(async () => {
    setTemplatesLoading(true); setTemplateError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/door-package-templates`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Saved packages could not be loaded.");
      setPackageTemplates(data.templates);
    } catch (cause) { setTemplateError(cause instanceof Error ? cause.message : "Saved packages could not be loaded."); }
    finally { setTemplatesLoading(false); }
  }, [projectId]);
  useEffect(() => { if (doorPackageOpen && editable) void loadPackageTemplates(); }, [doorPackageOpen, editable, loadPackageTemplates]);
  const canUpdateStatus = editable || role === "TECHNICIAN";
  const canManagePhotos = editable || role === "TECHNICIAN";
  const canEditPrintNotes = editable || role === "TECHNICIAN";
  const rotation = setupStep ? draftRotation : savedSetup.rotation;
  const visibleCrop = setupStep ? fullCrop : (savedSetup.crop || fullCrop);
  const viewScale = fitScale * zoom / 100;

  useEffect(() => {
    let disposed = false;
    const controller = new AbortController();
    async function load() {
      try {
        const projectResponse = await fetch(`/api/projects/${projectId}?printId=${encodeURIComponent(printId)}`, { cache: "no-store", signal: controller.signal });
        const payload = await projectResponse.json() as ProjectPayload;
        if (!projectResponse.ok) throw new Error(payload.error || "Project could not be loaded.");
        const currentPrint = payload.prints?.find((item) => item.id === printId);
        if (!currentPrint) throw new Error("Print not found in this project.");
        const parsedSetup = parseSetup(pageSetupJson(currentPrint.setupJson, 1)), parsedLayout = parseLayout(currentPrint.layoutJson);
        if (disposed) return;
        const averageIconScale = parsedLayout.placements.length ? parsedLayout.placements.reduce((total, placement) => total + placement.iconScale, 0) / parsedLayout.placements.length : 100;
        setProject(payload.project); setPrint(currentPrint); setRole(payload.role); setSetupJson(currentPrint.setupJson || "{}"); setDraftRotation(parsedSetup.rotation); setCropDraft(parsedSetup.crop || fullCrop); setAllPlacements(parsedLayout.placements); setAllDoorPackages(parsedLayout.doorPackages); setAllIconScale(clamp(Math.round(averageIconScale / 10) * 10, MIN_ICON_SCALE, MAX_ICON_SCALE)); setAllFovWalls(parsedLayout.fovWalls); setAllLineRuns(parsedLayout.lineRuns); setShowFovWalls(parsedLayout.showFovWalls); setShowDeviceLabels(parsedLayout.showDeviceLabels); layoutReady.current = true;
        if (editableRole(payload.role) && (!parsedSetup.complete || new URLSearchParams(window.location.search).has("setup"))) setSetupStep("crop");
        // Photos must not delay opening the blueprint itself.
        void fetch(`/api/projects/${projectId}/prints/${printId}/photos`, { cache: "no-store", signal: controller.signal })
          .then(async response => { if (!response.ok) return; const data = await response.json() as { photos?: PrintPhoto[] }; if (!disposed) setAllPhotos(Array.isArray(data.photos) ? data.photos : []); })
          .catch(() => {});
        const fileResponse = await fetch(`/api/projects/${projectId}/prints/${printId}/file`, { cache: "no-store", signal: controller.signal });
        if (!fileResponse.ok) throw new Error("The stored print could not be opened.");
        const blob = await fileResponse.blob();
        if (currentPrint.mimeType === "application/pdf") {
          const pdfjs = await import("pdfjs-dist"); pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
          const document = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
          if (disposed) { await document.destroy(); return; }
          pdfRef.current = document; setPageCount(document.numPages); setKind("pdf");
        } else {
          const bitmap = await createImageBitmap(blob);
          if (disposed) { bitmap.close(); return; }
          imageRef.current = bitmap; setKind("image");
        }
      } catch (cause) { if (!disposed) setError(cause instanceof Error ? cause.message : "The print could not be opened."); }
      finally { if (!disposed) setLoading(false); }
    }
    void load();
    return () => { disposed = true; controller.abort(); imageRef.current?.close(); imageRef.current = null; void pdfRef.current?.destroy(); pdfRef.current = null; };
  }, [printId, projectId]);

  useEffect(() => {
    const touches = activeTouches.current;
    const down = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      touches.add(event.pointerId);
      if (touches.size < 2) return;
      // A second finger turns the gesture into pan/pinch: undo anything the first finger started dragging.
      touchTap.current = null;
      const device = deviceDrag.current;
      if (device) {
        if (deviceMoveFrame.current !== null) { window.cancelAnimationFrame(deviceMoveFrame.current); deviceMoveFrame.current = null; }
        deviceMovePoint.current = null;
        if (device.active) setPlacements((items) => items.map((item) => item.id === device.id ? { ...item, x: device.originX, y: device.originY } : item));
        deviceDrag.current = null; setMovingId(null);
      }
      const marker = markerDrag.current;
      if (marker) {
        if (marker.active && marker.kind === "door") {
          setDoorPackages((items) => items.map((item) => item.id === marker.id ? { ...item, x: marker.originX, y: marker.originY } : item));
          setPlacements((items) => items.map((item) => marker.memberOrigins?.[item.id] ? { ...item, ...marker.memberOrigins[item.id] } : item));
        } else if (marker.active) setPhotos((items) => items.map((item) => item.id === marker.id ? { ...item, x: marker.originX, y: marker.originY } : item));
        markerDrag.current = null; setMovingMarkerId(null);
      }
      const fov = fovDrag.current;
      if (fov) { setPlacements((items) => items.map((item) => item.id === fov.id ? { ...item, ...fov.origin } : item)); fovDrag.current = null; }
    };
    const up = (event: PointerEvent) => { if (event.pointerType === "touch") touches.delete(event.pointerId); };
    window.addEventListener("pointerdown", down, { capture: true });
    window.addEventListener("pointerup", up, { capture: true });
    window.addEventListener("pointercancel", up, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", down, { capture: true });
      window.removeEventListener("pointerup", up, { capture: true });
      window.removeEventListener("pointercancel", up, { capture: true });
    };
  }, [setDoorPackages, setPhotos, setPlacements]);

  useEffect(() => () => {
    if (deviceMoveFrame.current !== null) window.cancelAnimationFrame(deviceMoveFrame.current);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let renderTask: { cancel: () => void; promise: Promise<unknown> } | null = null;
    async function renderPrint() {
      const canvas = canvasRef.current; if (!canvas || !kind) return;
      const context = canvas.getContext("2d", { alpha: false }); if (!context) return;
      if (kind === "pdf" && pdfRef.current) {
        const page = await pdfRef.current.getPage(pageNumber);
        if (cancelled) return;
        const baseViewport = page.getViewport({ scale: PDF_BASE_SCALE, rotation });
        if (!cancelled) setBaseSize({ width: baseViewport.width, height: baseViewport.height });
        // Bound the canvas allocation on large plans, especially on mobile.
        const desiredScale = viewScale * Math.min(window.devicePixelRatio || 1, 2);
        const renderScale = Math.min(desiredScale, Math.sqrt(16_000_000 / (baseViewport.width * baseViewport.height)), 8192 / Math.max(baseViewport.width, baseViewport.height));
        const viewport = page.getViewport({ scale: PDF_BASE_SCALE * renderScale, rotation });
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height); canvas.style.width = `${baseViewport.width * viewScale}px`; canvas.style.height = `${baseViewport.height * viewScale}px`;
        context.fillStyle = "white"; context.fillRect(0, 0, canvas.width, canvas.height); renderTask = page.render({ canvas, canvasContext: context, viewport }); await renderTask.promise;
      } else if (imageRef.current) {
        const image = imageRef.current, turned = rotation === 90 || rotation === 270, width = turned ? image.height : image.width, height = turned ? image.width : image.height;
        if (!cancelled) setBaseSize({ width, height });
        canvas.width = width; canvas.height = height; canvas.style.width = `${width * viewScale}px`; canvas.style.height = `${height * viewScale}px`;
        context.fillStyle = "white"; context.fillRect(0, 0, width, height); context.save();
        if (rotation === 90) { context.translate(width, 0); context.rotate(Math.PI / 2); } else if (rotation === 180) { context.translate(width, height); context.rotate(Math.PI); } else if (rotation === 270) { context.translate(0, height); context.rotate(-Math.PI / 2); }
        context.imageSmoothingEnabled = true; context.imageSmoothingQuality = "high"; context.drawImage(image, 0, 0); context.restore();
      }
    }
    const renderTimer = window.setTimeout(() => { void renderPrint().catch((cause: unknown) => { if (!cancelled && !(cause instanceof Error && cause.name === "RenderingCancelledException")) setError("The print could not be rendered in the editor."); }); }, 120);
    return () => { window.clearTimeout(renderTimer); cancelled = true; renderTask?.cancel(); };
  }, [kind, pageNumber, rotation, viewScale]);

  useEffect(() => {
    if (!layoutReady.current || !editable) return;
    const revision = ++saveRevision.current;
    setSaveStatus("Saving…");
    const timer = window.setTimeout(() => {
      const body = JSON.stringify({ layout: { version: 9, placements: allPlacements, doorPackages: allDoorPackages, fovWalls: allFovWalls, lineRuns: allLineRuns, showFovWalls, showDeviceLabels } });
      // Serialize writes so a slower earlier page edit cannot overwrite a newer one.
      saveQueue.current = saveQueue.current.catch(() => {}).then(async () => {
        if (saveRevision.current !== revision) return;
        try {
          const response = await fetch(`/api/projects/${projectId}/prints/${printId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body });
          if (!response.ok) throw new Error();
          if (saveRevision.current === revision) setSaveStatus("Saved");
        } catch { if (saveRevision.current === revision) setSaveStatus("Save failed"); }
      });
    }, 600);
    layoutSaveTimer.current = timer;
    return () => window.clearTimeout(timer);
  }, [allDoorPackages, editable, allFovWalls, allLineRuns, allPlacements, printId, projectId, showDeviceLabels, showFovWalls]);

  async function leaveEditor(event: ReactMouseEvent<HTMLAnchorElement>, href: string) {
    if (!editable) return;
    event.preventDefault();
    if (leavingEditor) return;
    setLeavingEditor(true); setSaveStatus("Saving…");
    if (layoutSaveTimer.current !== null) window.clearTimeout(layoutSaveTimer.current);
    try {
      await saveQueue.current;
      const response = await fetch(`/api/projects/${projectId}/prints/${printId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ layout: { version: 9, placements: allPlacements, doorPackages: allDoorPackages, fovWalls: allFovWalls, lineRuns: allLineRuns, showFovWalls, showDeviceLabels } }) });
      if (!response.ok) throw new Error("Changes could not be saved. Please try again before opening the report.");
      window.location.assign(href);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Changes could not be saved."); setSaveStatus("Save failed"); setLeavingEditor(false); }
  }

  const filteredTypes = useMemo(() => libraryDeviceTypes.filter((type) => type.system === activeSystem).map((type) => ({ ...type, subtypes: type.subtypes.filter((subtype) => `${subtype.name} ${type.name} ${productsForDevice(type.id, subtype.id).map((entry) => `${entry.manufacturer} ${entry.models.join(" ")}`).join(" ")}`.toLowerCase().includes(search.toLowerCase())) })).filter((type) => type.subtypes.length), [activeSystem, search]);
  const groups = useMemo(() => [...new Set(filteredTypes.map((type) => type.group))], [filteredTypes]);
  const activeMobileTypeId = filteredTypes.some((type) => type.id === mobileTypeId) ? mobileTypeId : (filteredTypes[0]?.id || "");
  const selected = placements.find((item) => item.id === selectedId) || null;
  const selectedDoorPackage = doorPackages.find((item) => item.id === selectedDoorPackageId) || null;
  const selectedPhoto = photos.find((item) => item.id === selectedPhotoId) || null;
  const printDoorPackageDisplayMode: DoorPackageDisplayMode | "mixed" = doorPackages.every((item) => item.displayMode === "package") ? "package" : doorPackages.every((item) => item.displayMode === "devices") ? "devices" : "mixed";
  const expandedDoorPackageIds = useMemo(() => new Set(doorPackages.filter((item) => item.displayMode === "devices").map((item) => item.id)), [doorPackages]);
  const sharedVisiblePlacements = useMemo(() => placements.filter((placement) => !placement.doorPackageId || expandedDoorPackageIds.has(placement.doorPackageId)), [expandedDoorPackageIds, placements]);
  const visiblePlacements = useMemo(() => placements.filter((placement) => !placement.doorPackageId || expandedDoorPackageIds.has(placement.doorPackageId) || placement.id === selectedId), [expandedDoorPackageIds, placements, selectedId]);
  const printPhotos = useMemo(() => photos.filter((photo) => !photo.targetDeviceId || !placements.some((placement) => placement.id === photo.targetDeviceId)), [photos, placements]);
  const selectedCatalog = selected ? catalogForPlacement(selected) : null;
  const selectedHasDualFov = selectedCatalog?.subtype.fovCount === 2;
  const selectedFovHead = selected ? getFovHead(selected, selectedHasDualFov ? activeFovHead : 1) : null;
  const selectedProducts = selected ? productsForDevice(selected.typeId, selected.subtypeId) : [];
  const selectedModels = selectedProducts.find((option) => option.manufacturer === selected?.manufacturer)?.models || [];
  const lineRunsForDisplay = lineRunDraft
    ? [...lineRuns.filter((run) => run.id !== editingLineRunId), lineRunDraft]
    : lineRuns;
  const draftBaseFeet = lineRunDraft && savedSetup.pixelsPerFoot ? lineRunDistance(lineRunDraft.points, savedSetup.pixelsPerFoot) : 0;
  const draftOverageFeet = draftBaseFeet * (lineRunDraft?.overagePercent || 0) / 100;
  const draftTotalFeet = draftBaseFeet + draftOverageFeet;
  const legendItems = useMemo(() => buildLegendItems(placements), [placements]);
  const cropPixels = { x: visibleCrop.x * baseSize.width, y: visibleCrop.y * baseSize.height, w: visibleCrop.w * baseSize.width, h: visibleCrop.h * baseSize.height };
  const blueprintActive = !setupStep && savedSetup.complete;
  const titleBlockHeight = blueprintActive ? Math.max(TITLE_BLOCK_HEIGHT, 32 + Math.ceil(legendItems.length / LEGEND_COLUMNS) * LEGEND_ROW_HEIGHT) : 0;
  const contentWidthBase = cropPixels.w + (blueprintActive ? SHEET_MARGIN * 2 : 0);
  const contentHeightBase = cropPixels.h + (blueprintActive ? SHEET_MARGIN * 2 + TITLE_BLOCK_GAP + titleBlockHeight : 0);
  const sheetWidthBase = blueprintActive ? Math.max(contentWidthBase, contentHeightBase * 1.5) : cropPixels.w;
  const sheetHeightBase = blueprintActive ? sheetWidthBase / 1.5 : cropPixels.h;
  const planOffsetX = blueprintActive ? (sheetWidthBase - cropPixels.w) / 2 : 0;
  const planOffsetY = blueprintActive ? SHEET_MARGIN + (sheetHeightBase - contentHeightBase) / 2 : 0;
  const titleBlockX = blueprintActive ? SHEET_MARGIN : 0;
  const titleBlockY = planOffsetY + cropPixels.h + TITLE_BLOCK_GAP;
  const titleBlockWidth = blueprintActive ? sheetWidthBase - SHEET_MARGIN * 2 : cropPixels.w;
  const fovPopupStyle = (() => {
    if (!selected || !selectedCatalog?.subtype.fov) return undefined;
    const stageWidth = stageRef.current?.clientWidth || 1000;
    const stageHeight = stageRef.current?.clientHeight || 700;
    const deviceX = pan.x + (planOffsetX + selected.x - cropPixels.x) * viewScale;
    const deviceY = pan.y + (planOffsetY + selected.y - cropPixels.y) * viewScale;
    const popupWidth = Math.min(240, Math.max(180, stageWidth - 24));
    const candidates = [
      { left: 12, top: 10, bottom: 10, width: popupWidth },
      { left: Math.max(12, stageWidth - popupWidth - 12), top: 10, bottom: 10, width: popupWidth },
    ];
    const direction = selected.fovRotation * Math.PI / 180;
    const score = (candidate: { left: number }) => {
      const dx = candidate.left + popupWidth / 2 - deviceX, dy = stageHeight / 2 - deviceY;
      const distance = Math.hypot(dx, dy);
      if (selected.fovAngle >= 359) return distance;
      const angle = Math.atan2(dy, dx);
      const separation = Math.abs(Math.atan2(Math.sin(angle - direction), Math.cos(angle - direction)));
      return separation * 10_000 + distance;
    };
    return candidates.sort((a, b) => score(b) - score(a))[0];
  })();

  const fitPrintInStage = useCallback((zoomLevel: number) => {
    const stage = stageRef.current;
    if (!stage || stage.clientWidth === 0 || stage.clientHeight === 0) return;
    const topClearance = setupStep ? 88 : 24;
    const sideClearance = 24;
    const bottomClearance = setupStep ? 50 : 24;
    const printWidth = Math.max(1, sheetWidthBase);
    const printHeight = Math.max(1, sheetHeightBase);
    const availableWidth = Math.max(1, stage.clientWidth - sideClearance * 2);
    const availableHeight = Math.max(1, stage.clientHeight - topClearance - bottomClearance);
    const widthFit = availableWidth / printWidth;
    const heightFit = availableHeight / printHeight;
    const nextFitScale = Math.min(2, widthFit, heightFit);
    const nextViewScale = nextFitScale * zoomLevel / 100;
    setFitScale(nextFitScale);
    setPan({
      x: Math.max(sideClearance, (stage.clientWidth - printWidth * nextViewScale) / 2),
      y: Math.max(topClearance, topClearance + (availableHeight - printHeight * nextViewScale) / 2),
    });
  }, [setupStep, sheetHeightBase, sheetWidthBase]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !kind) return;
    const updateFit = () => { zoomRef.current = MIN_ZOOM; setZoom(MIN_ZOOM); fitPrintInStage(MIN_ZOOM); };
    const frame = window.requestAnimationFrame(updateFit);
    const observer = new ResizeObserver(updateFit);
    observer.observe(stage);
    return () => { window.cancelAnimationFrame(frame); observer.disconnect(); };
  }, [fitPrintInStage, kind, printView, pageNumber]);

  const changeZoom = useCallback((value: number, clientX?: number, clientY?: number) => {
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(value / 10) * 10));
    if (nextZoom === zoom) return;
    const stage = stageRef.current;
    if (stage) {
      const rect = stage.getBoundingClientRect();
      const anchorX = (clientX ?? (rect.left + rect.width / 2)) - rect.left;
      const anchorY = (clientY ?? (rect.top + rect.height / 2)) - rect.top;
      const printX = (anchorX - pan.x) / viewScale;
      const printY = (anchorY - pan.y) / viewScale;
      const nextViewScale = fitScale * nextZoom / 100;
      setPan({ x: anchorX - printX * nextViewScale, y: anchorY - printY * nextViewScale });
    }
    zoomRef.current = nextZoom;
    setZoom(nextZoom);
  }, [fitScale, pan.x, pan.y, viewScale, zoom]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      changeZoom(zoomRef.current + (event.deltaY < 0 ? 10 : -10), event.clientX, event.clientY);
    };
    stage.addEventListener("wheel", handleWheel, { passive: false });
    return () => stage.removeEventListener("wheel", handleWheel);
  }, [changeZoom]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (["+", "=", "-", "_", "0"].includes(event.key)) event.preventDefault();
      if (event.key === "+" || event.key === "=") changeZoom(zoomRef.current + 10);
      else if (event.key === "-" || event.key === "_") changeZoom(zoomRef.current - 10);
      else if (event.key === "0") { zoomRef.current = MIN_ZOOM; setZoom(MIN_ZOOM); fitPrintInStage(MIN_ZOOM); }
    };
    window.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [changeZoom, fitPrintInStage]);
  function switchPage(nextPage: number) {
    if (nextPage === pageNumber || nextPage < 1 || nextPage > pageCount || savingSetup || photoUploading || statusSaving || setupStep) return;
    setSelectedId(null); setSelectedDoorPackageId(null); setSelectedPhotoId(null);
    setLineRunDraft(null); setEditingLineRunId(null); setDrawingFovWall(false); setWallDraft(null);
    setMovingId(null); setMovingMarkerId(null); setMode("select");
    setDoorPackageOpen(false); setPhotoDialogOpen(false); setCustomDeviceOpen(false);
    setScalePoints([]); setError(""); setStatusError("");
    zoomRef.current = MIN_ZOOM; setZoom(MIN_ZOOM); setPageNumber(nextPage);
    const nextSetup = parseSetup(pageSetupJson(setupJson, nextPage));
    setDraftRotation(nextSetup.rotation); setCropDraft(nextSetup.crop || fullCrop);
    if (editable && !nextSetup.complete) setSetupStep("crop");
  }
  function toggleWallVisibility(visible: boolean) {
    setShowFovWalls(visible);
    if (!visible) { setDrawingFovWall(false); setWallDraft(null); wallDrag.current = null; }
  }
  function resetView() { zoomRef.current = MIN_ZOOM; setZoom(MIN_ZOOM); fitPrintInStage(MIN_ZOOM); }
  function toggleMeasureMode() {
    if (!editable || setupStep) return;
    if (!savedSetup.pixelsPerFoot) {
      setDraftRotation(savedSetup.rotation); setCropDraft(savedSetup.crop || fullCrop); setScalePoints([]); setScaleFeet(""); setError(""); setMode("select"); setSetupStep("scale");
      return;
    }
    setSelectedId(null); setSelectedDoorPackageId(null); setSelectedPhotoId(null); setDrawingFovWall(false); setWallDraft(null);
    setMode((value) => value === "measure" ? "select" : "measure");
  }
  function rotateDraft(delta: number) { setDraftRotation((value) => (value + delta + 360) % 360); setCropDraft(fullCrop); setScalePoints([]); setPan({ x: 48, y: 86 }); }
  function centeredPlanPoint() {
    const crop = savedSetup.crop || fullCrop, stage = stageRef.current;
    return {
      x: clamp(crop.x * baseSize.width + ((stage?.clientWidth || 700) / 2 - pan.x) / viewScale - planOffsetX, crop.x * baseSize.width + 20, (crop.x + crop.w) * baseSize.width - 20),
      y: clamp(crop.y * baseSize.height + ((stage?.clientHeight || 600) / 2 - pan.y) / viewScale - planOffsetY, crop.y * baseSize.height + 20, (crop.y + crop.h) * baseSize.height - 20),
    };
  }
  async function savePackageTemplate(doorPackage: DoorPackage) {
    if (!editable || templateSaving) return;
    const members = placements.filter(item => item.doorPackageId === doorPackage.id);
    if (!members.length) { setTemplateError("Add at least one device before saving this package."); return; }
    setTemplateSaving(true); setTemplateError(""); setTemplateMessage("");
    try {
      const devices = members.map(item => templateDevice({ ...item, x: item.x - doorPackage.x, y: item.y - doorPackage.y }));
      const response = await fetch(`/api/projects/${projectId}/door-package-templates`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: doorPackage.name, displayMode: doorPackage.displayMode, iconScale: doorPackage.iconScale, devices }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Package could not be saved.");
      setPackageTemplates(items => [data.template, ...items]);
      setTemplateMessage(`“${data.template.name}” saved. Select it under Door package → Saved package on any print in this workspace.`);
    } catch (cause) { setTemplateError(cause instanceof Error ? cause.message : "Package could not be saved."); }
    finally { setTemplateSaving(false); }
  }
  function createDoorPackage() {
    if (!editable || setupStep) return;
    const point = centeredPlanPoint();
    const id = crypto.randomUUID();
    const name = doorPackageName.trim().slice(0, 80) || "Door Package";
    const label = doorPackageLabel.trim().slice(0, 30) || `D-${String(doorPackages.length + 1).padStart(2, "0")}`;
    const template = packageTemplates.find(item => item.id === templateId);
    if (templateId && !template) { setTemplateError("Choose an available saved package."); return; }
    setDoorPackages((items) => [...items, { id, name, label, x: point.x, y: point.y, iconScale: template?.iconScale || 100, displayMode: doorPackageDisplayMode }]);
    if (template) {
      const crop = savedSetup.crop || fullCrop;
      setPlacements(items => [...items, ...instantiatePackageDevices(template, id, point, items, device => device.customAbbreviation || deviceTypes.find(type => type.id === device.typeId)?.abbreviation || "DEV").map(item => ({ ...item, x: clamp(item.x, crop.x * baseSize.width + 20, (crop.x + crop.w) * baseSize.width - 20), y: clamp(item.y, crop.y * baseSize.height + 20, (crop.y + crop.h) * baseSize.height - 20) }))]);
    }
    setTemplateId(""); setTemplateMessage(""); setTemplateError("");
    setSelectedDoorPackageId(id); setSelectedId(null); setSelectedPhotoId(null); setDoorPackageOpen(false); setDoorPackageLabel(`D-${String(doorPackages.length + 2).padStart(2, "0")}`); setDoorPackageDisplayMode("package"); setMode("select");
  }
  function memberPoint(doorPackageId: string, memberIndex: number) {
    const doorPackage = doorPackages.find((item) => item.id === doorPackageId);
    if (!doorPackage) return centeredPlanPoint();
    const crop = savedSetup.crop || fullCrop, radius = 82 + Math.floor(memberIndex / 8) * 46, angle = -Math.PI / 2 + (memberIndex % 8) * Math.PI / 4;
    return {
      x: clamp(doorPackage.x + Math.cos(angle) * radius, crop.x * baseSize.width + 20, (crop.x + crop.w) * baseSize.width - 20),
      y: clamp(doorPackage.y + Math.sin(angle) * radius, crop.y * baseSize.height + 20, (crop.y + crop.h) * baseSize.height - 20),
    };
  }
  function placeDevice(type: DeviceType, subtype: DeviceSubtype, x: number, y: number, doorPackageId?: string) {
    if (!editable || setupStep) return;
    const crop = savedSetup.crop || fullCrop;
    const number = placements.filter((item) => item.typeId === type.id).length + 1;
    const dualFov = subtype.fovCount === 2;
    const packageId = doorPackageId && doorPackages.some((item) => item.id === doorPackageId) ? doorPackageId : undefined;
    const point = packageId ? memberPoint(packageId, placements.filter((item) => item.doorPackageId === packageId).length) : { x, y };
    const placement: Placement = { id: crypto.randomUUID(), typeId: type.id, subtypeId: subtype.id, x: clamp(point.x, crop.x * baseSize.width + 20, (crop.x + crop.w) * baseSize.width - 20), y: clamp(point.y, crop.y * baseSize.height + 20, (crop.y + crop.h) * baseSize.height - 20), label: `${type.abbreviation}-${String(number).padStart(2, "0")}`, manufacturer: subtype.manufacturer || "", model: subtype.model || "", iconScale: allIconScale, installStatus: "NOT_STARTED", fovEnabled: !!subtype.fov, fovAngle: subtype.angle || 90, fovRange: subtype.range || 30, fovRotation: 0, fovColor: DEFAULT_FOV_COLOR, ...(packageId ? { doorPackageId: packageId } : {}), ...(dualFov ? { fov2Enabled: true, fov2Angle: subtype.angle || 90, fov2Range: subtype.range || 30, fov2Rotation: 180, fov2Color: DEFAULT_FOV_2_COLOR } : {}) };
    setPlacements((items) => [...items, placement]); setSelectedPhotoId(null); setActiveFovHead(1); setDrawingFovWall(false); setWallDraft(null); setMode("select");
    if (packageId) { setSelectedDoorPackageId(packageId); setSelectedId(null); } else { setSelectedDoorPackageId(null); setSelectedId(placement.id); }
  }
  // AI Assist: text printed on the plan (with its position) helps the model put devices in the right rooms.
  async function readPlanForAi(): Promise<{ printText: AiPrintText[]; snapshot: Awaited<ReturnType<typeof imageForAi>> | null }> {
    const crop = savedSetup.crop || fullCrop;
    const printText: AiPrintText[] = [];
    if (kind === "pdf" && pdfRef.current) {
      const page = await pdfRef.current.getPage(pageNumber);
      const viewport = page.getViewport({ scale: PDF_BASE_SCALE, rotation });
      const content = await page.getTextContent();
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const [vx, vy] = viewport.convertToViewportPoint(item.transform[4] + item.width / 2, item.transform[5] + item.height / 2);
        const x = (vx / viewport.width - crop.x) / crop.w, y = (vy / viewport.height - crop.y) / crop.h;
        if (x < 0 || x > 1 || y < 0 || y > 1) continue;
        printText.push({ t: item.str.trim().slice(0, 80), x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 });
        if (printText.length >= AI_MAX_PRINT_TEXT) break;
      }
    }
    // Scanned and image prints have little or no text, so the model looks at the plan itself instead.
    const snapshot = printText.length < 20 && canvasRef.current ? await imageForAi(canvasRef.current, "Floor plan", crop) : null;
    return { printText, snapshot };
  }
  function applyAiSuggestions(suggestions: AiSuggestion[]) {
    const crop = savedSetup.crop || fullCrop;
    const area = { left: crop.x * baseSize.width, top: crop.y * baseSize.height, width: crop.w * baseSize.width, height: crop.h * baseSize.height };
    const added = placementsFromSuggestions(suggestions, allPlacements, area, allIconScale);
    setPlacements((items) => [...items, ...added]); setSelectedId(null); setSelectedDoorPackageId(null); setSelectedPhotoId(null); setMode("select");
    return added.map((item) => item.id);
  }
  function undoAiSuggestions(ids: string[]) {
    const remove = new Set(ids);
    setAllPlacements((items) => items.filter((item) => !remove.has(item.id)));
  }
  function addCustomDevice() {
    if (!editable || setupStep) return;
    const name = customName.trim() || "Custom Device";
    const abbreviation = customAbbreviation.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 6) || "CST";
    const packageId = undefined;
    const point = { x: 0, y: 0 };
    const number = placements.filter((item) => item.typeId === "custom").length + 1;
    const placement: Placement = { id: crypto.randomUUID(), typeId: "custom", subtypeId: "custom-device", x: point.x, y: point.y, label: `${abbreviation}-${String(number).padStart(2, "0")}`, manufacturer: "", model: "", iconScale: allIconScale, installStatus: "NOT_STARTED", fovEnabled: customHasFov, fovAngle: 90, fovRange: 30, fovRotation: 0, fovColor: DEFAULT_FOV_COLOR, customName: name, customAbbreviation: abbreviation, customPhoto: customPhoto || "/brand/lowvolt-studio-app-icon.png", customHasFov, ...(packageId ? { doorPackageId: packageId } : {}) };
    setCustomLibraryDevices((items) => [...items, placement]); setCustomDeviceOpen(false);
  }
  async function chooseCustomPhoto(file?: File) {
    if (!file) return;
    setCustomImageError("");
    try { setCustomPhoto(await resizeCustomImage(file)); }
    catch (cause) { setCustomImageError(cause instanceof Error ? cause.message : "That image could not be opened."); }
  }
  function startLibraryDrag(event: ReactDragEvent<HTMLElement>, type: DeviceType, subtype: DeviceSubtype) {
    if (!editable || setupStep) { event.preventDefault(); return; }
    event.dataTransfer.effectAllowed = "copy";
    event.dataTransfer.setData("application/x-lowvolt-device", JSON.stringify({ typeId: type.id, subtypeId: subtype.id }));
    setDraggingLibrary(true);
  }
  function dropDeviceAt(type: DeviceType, subtype: DeviceSubtype, clientX: number, clientY: number) {
    if (!editable || setupStep) return;
    const target = document.elementFromPoint(clientX, clientY);
    const packageId = target?.closest<HTMLElement>("[data-door-package-id]")?.dataset.doorPackageId;
    const rect = planRef.current?.getBoundingClientRect();
    if (!rect || (!packageId && (!stageRef.current?.contains(target) || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom))) return;
    const crop = savedSetup.crop || fullCrop;
    const x = crop.x * baseSize.width + (clientX - rect.left) / viewScale;
    const y = crop.y * baseSize.height + (clientY - rect.top) / viewScale;
    const custom = customLibraryDevices.find((item) => item.id === subtype.id);
    if (custom) {
      const point = packageId ? memberPoint(packageId, placements.filter((item) => item.doorPackageId === packageId).length) : { x, y };
      const number = placements.filter((item) => item.typeId === "custom").length + 1;
      const placement = { ...custom, id: crypto.randomUUID(), ...point, label: `${custom.customAbbreviation}-${String(number).padStart(2, "0")}`, ...(packageId ? { doorPackageId: packageId } : {}) };
      setPlacements((items) => [...items, placement]);
      setSelectedDoorPackageId(packageId || null); setSelectedId(packageId ? null : placement.id); setSelectedPhotoId(null); setMode("select");
    } else placeDevice(type, subtype, x, y, packageId);
  }
  function dropLibraryDevice(event: ReactDragEvent<HTMLElement>) {
    event.preventDefault(); event.stopPropagation(); setDraggingLibrary(false);
    try {
      const payload = JSON.parse(event.dataTransfer.getData("application/x-lowvolt-device")) as { typeId?: string; subtypeId?: string };
      const custom = customLibraryDevices.find((item) => item.id === payload.subtypeId);
      const catalog = custom ? catalogForPlacement(custom) : null;
      const type = catalog?.type || deviceTypes.find((item) => item.id === payload.typeId);
      const subtype = catalog ? { ...catalog.subtype, id: custom!.id } : type?.subtypes.find((item) => item.id === payload.subtypeId);
      if (type && subtype) dropDeviceAt(type, subtype, event.clientX, event.clientY);
    } catch { /* Ignore non-device drops. */ }
  }
  function startLibraryPointer(event: ReactPointerEvent<HTMLButtonElement>, type: DeviceType, subtype: DeviceSubtype) {
    if (event.pointerType === "mouse" || !event.isPrimary || !editable || setupStep) return;
    event.preventDefault();
    event.currentTarget.draggable = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    libraryPointer.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, active: false, type, subtype };
  }
  function moveLibraryPointer(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = libraryPointer.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) >= 10) { drag.active = true; setDraggingLibrary(true); }
  }
  function endLibraryPointer(event: ReactPointerEvent<HTMLButtonElement>, cancelled = false) {
    const drag = libraryPointer.current;
    libraryPointer.current = null;
    setDraggingLibrary(false);
    event.currentTarget.draggable = editable && !setupStep;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (!cancelled && drag?.active && drag.pointerId === event.pointerId) dropDeviceAt(drag.type, drag.subtype, event.clientX, event.clientY);
  }
  function libraryTile(type: DeviceType, subtype: DeviceSubtype, extraClass = "") {
    return <div key={subtype.id} className={`product-tile ${extraClass}`} aria-disabled={!editable || !!setupStep} draggable={editable && !setupStep} onDragStart={(event) => startLibraryDrag(event, type, subtype)} onDragEnd={() => setDraggingLibrary(false)} title={`Drag ${subtype.name} onto the blueprint`}>
      <Image src={subtype.photo} alt="" width={58} height={58} draggable={false} unoptimized />
      <span><b>{subtype.name}</b><small>{type.name}</small></span>
      <button type="button" className="product-drag-handle" aria-label={`Drag ${subtype.name} onto the print`} style={{ touchAction: "none" }} onPointerDown={(event) => startLibraryPointer(event, type, subtype)} onPointerMove={moveLibraryPointer} onPointerUp={(event) => endLibraryPointer(event)} onPointerCancel={(event) => endLibraryPointer(event, true)} onLostPointerCapture={(event) => { if (libraryPointer.current) endLibraryPointer(event, true); }} disabled={!editable || !!setupStep}>⠿ Drag</button>
    </div>;
  }
  function startPan(event: ReactPointerEvent<HTMLDivElement>) {
    if (setupStep || mode === "measure" || drawingFovWall || (event.button !== 0 && event.button !== 1)) return;
    event.preventDefault();
    if (event.pointerType === "touch") {
      // Touches on unselected devices land here so they can pan/pinch; remember the target to select it on a tap.
      const hit = stagePointers.current.size === 0 ? (event.target as HTMLElement).closest<HTMLElement>("[data-placement-id],[data-door-package-id],[data-photo-id]") : null;
      touchTap.current = hit ? { pointerId: event.pointerId, x: event.clientX, y: event.clientY, kind: hit.dataset.placementId ? "device" : hit.dataset.doorPackageId ? "door" : "photo", id: hit.dataset.placementId || hit.dataset.doorPackageId || hit.dataset.photoId || "" } : null;
    }
    setSelectedId(null); setSelectedDoorPackageId(null); setSelectedPhotoId(null); setWallDraft(null);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (event.pointerType === "touch") {
      stagePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (stagePointers.current.size >= 2) {
        const [first, second] = [...stagePointers.current.values()].slice(0, 2);
        const rect = event.currentTarget.getBoundingClientRect();
        const anchorX = (first.x + second.x) / 2 - rect.left;
        const anchorY = (first.y + second.y) / 2 - rect.top;
        pinchDrag.current = {
          distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
          zoom: zoomRef.current,
          printX: (anchorX - pan.x) / viewScale,
          printY: (anchorY - pan.y) / viewScale,
        };
        panDrag.current = null;
        return;
      }
    }
    panDrag.current = { x: event.clientX, y: event.clientY, originX: pan.x, originY: pan.y };
  }
  function movePan(event: ReactPointerEvent<HTMLDivElement>) {
    const tap = touchTap.current;
    if (tap && tap.pointerId === event.pointerId && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) >= 10) touchTap.current = null;
    if (event.pointerType === "touch" && stagePointers.current.has(event.pointerId)) {
      stagePointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const pinch = pinchDrag.current;
      if (pinch && stagePointers.current.size >= 2) {
        event.preventDefault();
        const [first, second] = [...stagePointers.current.values()].slice(0, 2);
        const rect = event.currentTarget.getBoundingClientRect();
        const anchorX = (first.x + second.x) / 2 - rect.left;
        const anchorY = (first.y + second.y) / 2 - rect.top;
        const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
        const nextZoom = clamp(Math.round(pinch.zoom * distance / pinch.distance), MIN_ZOOM, MAX_ZOOM);
        const nextViewScale = fitScale * nextZoom / 100;
        zoomRef.current = nextZoom;
        setZoom(nextZoom);
        setPan({ x: anchorX - pinch.printX * nextViewScale, y: anchorY - pinch.printY * nextViewScale });
        return;
      }
    }
    if (panDrag.current) setPan({ x: panDrag.current.originX + event.clientX - panDrag.current.x, y: panDrag.current.originY + event.clientY - panDrag.current.y });
  }
  function endStagePointer(event: ReactPointerEvent<HTMLDivElement>) {
    stagePointers.current.delete(event.pointerId);
    const tap = touchTap.current;
    if (tap && tap.pointerId === event.pointerId) {
      touchTap.current = null;
      if (event.type === "pointerup" && stagePointers.current.size === 0) selectTapped(tap);
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    if (stagePointers.current.size < 2) pinchDrag.current = null;
    panDrag.current = null;
  }
  function selectTapped(tap: { kind: "device" | "door" | "photo"; id: string }) {
    setMode("select"); setDrawingFovWall(false); setWallDraft(null);
    if (tap.kind === "device") {
      const placement = placements.find((item) => item.id === tap.id);
      if (!placement) return;
      setActiveFovHead(1); setSelectedId(placement.id); setSelectedPhotoId(null); setSelectedDoorPackageId(placement.doorPackageId || null);
    } else if (tap.kind === "door") { setSelectedDoorPackageId(tap.id); setSelectedId(null); setSelectedPhotoId(null); }
    else { setSelectedPhotoId(tap.id); setSelectedId(null); setSelectedDoorPackageId(null); }
  }
  function startDevicePointer(event: ReactPointerEvent<HTMLButtonElement>, placement: Placement) {
    if (event.button !== 0) return;
    // On touch, only an already-selected device can be dragged; anything else (or a second finger) pans/pinches the print.
    if (event.pointerType === "touch" && (activeTouches.current.size > 1 || selectedId !== placement.id)) return;
    event.preventDefault(); event.stopPropagation();
    setMode("select");
    if (selectedId !== placement.id) { setActiveFovHead(1); setDrawingFovWall(false); setWallDraft(null); }
    setSelectedId(placement.id); setSelectedPhotoId(null); setSelectedDoorPackageId(placement.doorPackageId || null);
    if (!editable) return;
    deviceDrag.current = { id: placement.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, originX: placement.x, originY: placement.y, active: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveDevice(event: ReactPointerEvent<HTMLButtonElement>) {
    const dragging = deviceDrag.current;
    if (!dragging || dragging.pointerId !== event.pointerId) return;
    event.stopPropagation();
    if (!dragging.active) {
      if (Math.hypot(event.clientX - dragging.x, event.clientY - dragging.y) < (event.pointerType === "touch" ? 10 : 5)) return;
      dragging.active = true;
      setMovingId(dragging.id);
    }
    event.preventDefault();
    const crop = savedSetup.crop || fullCrop;
    const x = clamp(dragging.originX + (event.clientX - dragging.x) / viewScale, crop.x * baseSize.width, (crop.x + crop.w) * baseSize.width);
    const y = clamp(dragging.originY + (event.clientY - dragging.y) / viewScale, crop.y * baseSize.height, (crop.y + crop.h) * baseSize.height);
    deviceMovePoint.current = { id: dragging.id, x, y };
    if (deviceMoveFrame.current === null) deviceMoveFrame.current = window.requestAnimationFrame(() => {
      const point = deviceMovePoint.current;
      if (point) setPlacements((items) => items.map((item) => item.id === point.id ? { ...item, x: point.x, y: point.y } : item));
      deviceMovePoint.current = null;
      deviceMoveFrame.current = null;
    });
  }
  function endDevicePointer(event: ReactPointerEvent<HTMLButtonElement>) {
    event.stopPropagation();
    const dragging = deviceDrag.current;
    if (deviceMoveFrame.current !== null) { window.cancelAnimationFrame(deviceMoveFrame.current); deviceMoveFrame.current = null; }
    const point = deviceMovePoint.current;
    if (point) setPlacements((items) => items.map((item) => item.id === point.id ? { ...item, x: point.x, y: point.y } : item));
    deviceMovePoint.current = null;
    if (dragging?.pointerId === event.pointerId && event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    deviceDrag.current = null; setMovingId(null);
  }
  function startMarkerPointer(event: ReactPointerEvent<HTMLButtonElement>, kind: "door" | "photo", marker: DoorPackage | PrintPhoto) {
    if (event.button !== 0) return;
    const markerSelected = kind === "door" ? selectedDoorPackageId === marker.id && !selectedId : selectedPhotoId === marker.id;
    if (event.pointerType === "touch" && (activeTouches.current.size > 1 || !markerSelected)) return;
    event.preventDefault(); event.stopPropagation(); setMode("select");
    if (kind === "door") { setSelectedDoorPackageId(marker.id); setSelectedId(null); setSelectedPhotoId(null); }
    else { setSelectedPhotoId(marker.id); setSelectedId(null); setSelectedDoorPackageId(null); }
    if ((kind === "door" && !editable) || (kind === "photo" && !canManagePhotos)) return;
    const memberOrigins = kind === "door" ? Object.fromEntries(placements.filter((item) => item.doorPackageId === marker.id).map((item) => [item.id, { x: item.x, y: item.y }])) : undefined;
    markerDrag.current = { kind, id: marker.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, originX: marker.x, originY: marker.y, active: false, memberOrigins };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function markerPoint(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = markerDrag.current, crop = savedSetup.crop || fullCrop;
    if (!drag) return null;
    return {
      x: clamp(drag.originX + (event.clientX - drag.x) / viewScale, crop.x * baseSize.width, (crop.x + crop.w) * baseSize.width),
      y: clamp(drag.originY + (event.clientY - drag.y) / viewScale, crop.y * baseSize.height, (crop.y + crop.h) * baseSize.height),
    };
  }
  function moveMarker(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = markerDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    if (!drag.active) { if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < (event.pointerType === "touch" ? 10 : 5)) return; drag.active = true; setMovingMarkerId(drag.id); }
    const point = markerPoint(event); if (!point) return;
    if (drag.kind === "door") {
      const dx = point.x - drag.originX, dy = point.y - drag.originY;
      setDoorPackages((items) => items.map((item) => item.id === drag.id ? { ...item, ...point } : item));
      setPlacements((items) => items.map((item) => drag.memberOrigins?.[item.id] ? { ...item, x: drag.memberOrigins[item.id].x + dx, y: drag.memberOrigins[item.id].y + dy } : item));
    } else setPhotos((items) => items.map((item) => item.id === drag.id ? { ...item, ...point } : item));
  }
  function endMarker(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = markerDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    const point = markerPoint(event);
    if (point && drag.active && drag.kind === "photo") void patchPhoto(drag.id, point);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    markerDrag.current = null; setMovingMarkerId(null);
  }
  function startFovDrag(event: ReactPointerEvent<HTMLButtonElement>, placement: Placement, head: FovHeadNumber) {
    if (!editable || event.button !== 0) return;
    if (event.pointerType === "touch" && activeTouches.current.size > 1) return;
    event.preventDefault(); event.stopPropagation();
    setActiveFovHead(head);
    fovDrag.current = { id: placement.id, head, pointerId: event.pointerId, origin: head === 2 ? { fov2Rotation: placement.fov2Rotation, fov2Range: placement.fov2Range } : { fovRotation: placement.fovRotation, fovRange: placement.fovRange } };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveFovDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = fovDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    const point = fovWallPoint(event.clientX, event.clientY);
    const pixelsPerFoot = savedSetup.pixelsPerFoot || FOV_PIXELS_PER_FOOT;
    setPlacements((items) => items.map((item) => {
      if (item.id !== drag.id) return item;
      const dx = point.x - item.x, dy = point.y - item.y;
      const rotation = (Math.round(Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360;
      const range = clamp(Math.round(Math.hypot(dx, dy) / pixelsPerFoot), 5, 250);
      return drag.head === 2 ? { ...item, fov2Rotation: rotation, fov2Range: range } : { ...item, fovRotation: rotation, fovRange: range };
    }));
  }
  function endFovDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = fovDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    fovDrag.current = null;
  }
  function fovWallPoint(clientX: number, clientY: number) {
    const rect = planRef.current?.getBoundingClientRect();
    if (!rect) return { x: cropPixels.x, y: cropPixels.y };
    return {
      x: cropPixels.x + clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1) * cropPixels.w,
      y: cropPixels.y + clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1) * cropPixels.h,
    };
  }
  function addLineRunPoint(event: ReactPointerEvent<HTMLDivElement>) {
    if (mode !== "measure" || !editable || !savedSetup.pixelsPerFoot || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    const point = fovWallPoint(event.clientX, event.clientY);
    setLineRunDraft((current) => current
      ? { ...current, points: [...current.points, point] }
      : { id: crypto.randomUUID(), name: `Run ${lineRuns.length + 1}`, points: [point], overagePercent: DEFAULT_LINE_RUN_OVERAGE, color: LINE_RUN_COLORS[lineRuns.length % LINE_RUN_COLORS.length] });
  }
  function editLineRun(run: LineRun) {
    setEditingLineRunId(run.id); setLineRunDraft({ ...run, points: run.points.map((point) => ({ ...point })) }); setMode("measure");
  }
  function cancelLineRunDraft() { setLineRunDraft(null); setEditingLineRunId(null); }
  function saveLineRun() {
    if (!editable || !lineRunDraft || lineRunDraft.points.length < 2) return;
    const savedRun: LineRun = {
      ...lineRunDraft,
      name: lineRunDraft.name.trim().slice(0, 80) || `Run ${lineRuns.length + 1}`,
      overagePercent: clamp(Number(lineRunDraft.overagePercent) || 0, 0, 100),
      color: sanitizeLineRunColor(lineRunDraft.color),
    };
    setLineRuns((items) => editingLineRunId ? items.map((item) => item.id === editingLineRunId ? savedRun : item) : [...items, savedRun]);
    cancelLineRunDraft();
  }
  function deleteLineRun(id: string) {
    if (!editable) return;
    setLineRuns((items) => items.filter((item) => item.id !== id));
    if (editingLineRunId === id) cancelLineRunDraft();
  }
  function startFovWall(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drawingFovWall || !editable || !selectedCatalog?.subtype.fov || event.button !== 0) return;
    event.preventDefault(); event.stopPropagation();
    const point = fovWallPoint(event.clientX, event.clientY);
    wallDrag.current = { pointerId: event.pointerId, x1: point.x, y1: point.y };
    setWallDraft({ x1: point.x, y1: point.y, x2: point.x, y2: point.y });
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveFovWall(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = wallDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    const point = fovWallPoint(event.clientX, event.clientY);
    setWallDraft({ x1: drag.x1, y1: drag.y1, x2: point.x, y2: point.y });
  }
  function endFovWall(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = wallDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    const point = fovWallPoint(event.clientX, event.clientY);
    if (Math.hypot(point.x - drag.x1, point.y - drag.y1) >= 8) setFovWalls((items) => [...items, { id: crypto.randomUUID(), x1: drag.x1, y1: drag.y1, x2: point.x, y2: point.y }]);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    wallDrag.current = null; setWallDraft(null);
  }
  function cancelFovWall(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = wallDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault(); event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    wallDrag.current = null; setWallDraft(null);
  }
  async function updateDeviceStatus(placement: Placement, status: DeviceInstallStatus) {
    if (!canUpdateStatus || statusSaving) return;
    setStatusSaving(placement.id); setSaveStatus("Saving…"); setStatusError("");
    try {
      const response = await fetch(`/api/projects/${projectId}/prints/${printId}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ statusUpdate: { placementId: placement.id, status } }),
      });
      const payload = await response.json() as { error?: string; status?: DeviceInstallStatus; statusUpdatedAt?: number; statusUpdatedBy?: string };
      if (!response.ok || !payload.status) throw new Error(payload.error || "Device status could not be saved.");
      setPlacements((items) => items.map((item) => item.id === placement.id ? {
        ...item,
        installStatus: payload.status as DeviceInstallStatus,
        statusUpdatedAt: payload.statusUpdatedAt,
        statusUpdatedBy: payload.statusUpdatedBy,
      } : item));
      setSaveStatus("Saved");
    } catch (cause) {
      setSaveStatus("Save failed");
      setStatusError(cause instanceof Error ? cause.message : "Device status could not be saved.");
    } finally {
      setStatusSaving("");
    }
  }
  function openPhotoDialog(targetDeviceId: string | null = null) {
    setPhotoTargetDeviceId(targetDeviceId); setPhotoTitle(""); setPhotoError(""); setPhotoDialogOpen(true);
  }
  async function uploadPhoto(file?: File) {
    if (!file || photoUploading) return;
    const target = photoTargetDeviceId ? placements.find((item) => item.id === photoTargetDeviceId) : null;
    const point = target ? { x: target.x, y: target.y } : centeredPlanPoint();
    setPhotoUploading(true); setPhotoError(""); setSaveStatus("Saving…");
    try {
      const form = new FormData();
      form.set("pageNumber", String(pageNumber)); form.set("photo", file); form.set("title", photoTitle); form.set("x", String(point.x)); form.set("y", String(point.y));
      if (target) form.set("targetDeviceId", target.id);
      const response = await fetch(`/api/projects/${projectId}/prints/${printId}/photos`, { method: "POST", body: form });
      const payload = await response.json() as { error?: string; photo?: PrintPhoto };
      if (!response.ok || !payload.photo) throw new Error(payload.error || "The photo could not be saved.");
      setPhotos((items) => [...items, payload.photo as PrintPhoto]); setSelectedPhotoId(target ? null : payload.photo.id); setSelectedId(target?.id || null); setPhotoDialogOpen(false); setSaveStatus("Saved");
    } catch (cause) { setPhotoError(cause instanceof Error ? cause.message : "The photo could not be saved."); setSaveStatus("Save failed"); }
    finally { setPhotoUploading(false); }
  }
  async function patchPhoto(photoId: string, changes: Partial<Pick<PrintPhoto, "title" | "targetDeviceId" | "x" | "y">>) {
    try {
      const response = await fetch(`/api/projects/${projectId}/prints/${printId}/photos/${photoId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(changes) });
      const payload = await response.json() as { error?: string; photo?: PrintPhoto };
      if (!response.ok || !payload.photo) throw new Error(payload.error || "The photo could not be updated.");
      setPhotos((items) => items.map((item) => item.id === photoId ? payload.photo as PrintPhoto : item)); setSaveStatus("Saved");
    } catch (cause) { setPhotoError(cause instanceof Error ? cause.message : "The photo could not be updated."); setSaveStatus("Save failed"); }
  }
  async function deletePhoto(photoId: string) {
    if (!canManagePhotos) return;
    try {
      const response = await fetch(`/api/projects/${projectId}/prints/${printId}/photos/${photoId}`, { method: "DELETE" });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error || "The photo could not be removed.");
      setPhotos((items) => items.filter((item) => item.id !== photoId)); setSelectedPhotoId(null); setSaveStatus("Saved");
    } catch (cause) { setPhotoError(cause instanceof Error ? cause.message : "The photo could not be removed."); setSaveStatus("Save failed"); }
  }
  function assignSelectedToDoorPackage(doorPackageId: string) {
    if (!selected || !editable) return;
    if (!doorPackageId) { setPlacements((items) => items.map((item) => item.id === selected.id ? { ...item, doorPackageId: undefined } : item)); setSelectedDoorPackageId(null); return; }
    const point = memberPoint(doorPackageId, placements.filter((item) => item.doorPackageId === doorPackageId && item.id !== selected.id).length);
    setPlacements((items) => items.map((item) => item.id === selected.id ? { ...item, doorPackageId, x: point.x, y: point.y } : item)); setSelectedDoorPackageId(doorPackageId);
  }
  function deleteDevice(placement: Placement) {
    setPlacements((items) => items.filter((item) => item.id !== placement.id)); setSelectedId(null);
    for (const photo of photos.filter((item) => item.targetDeviceId === placement.id)) {
      setPhotos((items) => items.map((item) => item.id === photo.id ? { ...item, targetDeviceId: null, x: placement.x, y: placement.y } : item));
      void patchPhoto(photo.id, { targetDeviceId: null, x: placement.x, y: placement.y });
    }
  }
  function deleteDoorPackage(doorPackage: DoorPackage) {
    setDoorPackages((items) => items.filter((item) => item.id !== doorPackage.id));
    setPlacements((items) => items.map((item) => item.doorPackageId === doorPackage.id ? { ...item, doorPackageId: undefined } : item));
    setSelectedDoorPackageId(null);
  }
  function updateSelected(changes: Partial<Placement>) { if (!selected) return; setPlacements((items) => items.map((item) => item.id === selected.id ? { ...item, ...changes } : item)); }
  function updateSelectedFov(head: FovHeadNumber, field: "enabled" | "angle" | "range" | "rotation" | "color", value: boolean | number | string) {
    const keys = head === 2
      ? { enabled: "fov2Enabled", angle: "fov2Angle", range: "fov2Range", rotation: "fov2Rotation", color: "fov2Color" }
      : { enabled: "fovEnabled", angle: "fovAngle", range: "fovRange", rotation: "fovRotation", color: "fovColor" };
    updateSelected({ [keys[field]]: value } as Partial<Placement>);
  }
  function resizeAllIcons(value: number) { const size = clamp(value, MIN_ICON_SCALE, MAX_ICON_SCALE); setAllIconScale(size); setPlacements((items) => items.map((item) => ({ ...item, iconScale: size }))); }
  function setPrintDoorPackageDisplayMode(displayMode: DoorPackageDisplayMode) {
    setDoorPackages((items) => items.map((item) => item.displayMode === displayMode ? item : { ...item, displayMode }));
    if (displayMode === "package") setSelectedId((current) => current && placements.some((item) => item.id === current && item.doorPackageId) ? null : current);
  }

  async function savePrintDocument(documentKind: PrintDocumentKind, document: Pick<PrintDocument, "title" | "content">) {
    const response = await fetch(`/api/projects/${projectId}/prints/${printId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ document: { kind: documentKind, title: document.title, content: document.content } }) });
    const payload = await response.json() as { error?: string; print?: { document?: unknown } };
    if (!response.ok) throw new Error(payload.error || "The print document could not be saved.");
    if (!payload.print?.document || typeof payload.print.document !== "object") throw new Error("The saved print document could not be read.");
    const saved = payload.print.document as PrintDocument;
    setPrint((current) => current ? { ...current, [documentKind]: saved } : current);
    return saved;
  }
  function cropPoint(clientX: number, clientY: number) { const rect = sheetRef.current?.getBoundingClientRect(); if (!rect) return { x: 0, y: 0 }; return { x: clamp((clientX - rect.left) / rect.width, 0, 1), y: clamp((clientY - rect.top) / rect.height, 0, 1) }; }
  function updateCrop(clientX: number, clientY: number) { const drag = cropDrag.current; if (!drag) return; const point = cropPoint(clientX, clientY); setCropDraft({ x: Math.min(drag.startX, point.x), y: Math.min(drag.startY, point.y), w: Math.abs(point.x - drag.startX), h: Math.abs(point.y - drag.startY) }); }
  function autoPanCrop() { const drag = cropDrag.current, stage = stageRef.current; if (!drag || !stage) { cropFrame.current = null; return; } const rect = stage.getBoundingClientRect(), edge = 70; let dx = 0, dy = 0; if (drag.clientX < rect.left + edge) dx = 18; else if (drag.clientX > rect.right - edge) dx = -18; if (drag.clientY < rect.top + edge) dy = 18; else if (drag.clientY > rect.bottom - edge) dy = -18; if (dx || dy) { setPan((value) => ({ x: value.x + dx, y: value.y + dy })); window.setTimeout(() => updateCrop(drag.clientX, drag.clientY), 0); } cropFrame.current = window.requestAnimationFrame(autoPanCrop); }
  function startCrop(event: ReactPointerEvent<HTMLDivElement>) { if (setupStep !== "crop") return; event.stopPropagation(); const point = cropPoint(event.clientX, event.clientY); cropDrag.current = { startX: point.x, startY: point.y, clientX: event.clientX, clientY: event.clientY }; event.currentTarget.setPointerCapture(event.pointerId); setCropDraft({ x: point.x, y: point.y, w: 0, h: 0 }); if (!cropFrame.current) cropFrame.current = window.requestAnimationFrame(autoPanCrop); }
  function moveCrop(event: ReactPointerEvent<HTMLDivElement>) { if (!cropDrag.current) return; cropDrag.current.clientX = event.clientX; cropDrag.current.clientY = event.clientY; updateCrop(event.clientX, event.clientY); }
  function endCrop() { cropDrag.current = null; if (cropFrame.current) window.cancelAnimationFrame(cropFrame.current); cropFrame.current = null; }
  function addScalePoint(event: ReactPointerEvent<HTMLDivElement>) { if (setupStep !== "scale" || scalePoints.length >= 2) return; const point = cropPoint(event.clientX, event.clientY); setScalePoints((items) => [...items, { x: point.x * baseSize.width, y: point.y * baseSize.height }]); }
  async function finishSetup(skipScale: boolean) { let pixelsPerFoot: number | null = null; if (!skipScale) { const feet = Number(scaleFeet); if (scalePoints.length !== 2 || !Number.isFinite(feet) || feet <= 0) { setError("Click two points and enter the known distance in feet."); return; } pixelsPerFoot = Math.hypot(scalePoints[1].x - scalePoints[0].x, scalePoints[1].y - scalePoints[0].y) / feet; } const crop = cropDraft.w > .995 && cropDraft.h > .995 && cropDraft.x < .005 && cropDraft.y < .005 ? null : cropDraft, setup = { rotation: draftRotation, crop, pixelsPerFoot, complete: true }; setSavingSetup(true); setError(""); try { const response = await fetch(`/api/projects/${projectId}/prints/${printId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ setup, setupPage: pageNumber }) }); const payload = await response.json() as { error?: string }; if (!response.ok) throw new Error(payload.error || "Print setup could not be saved."); setSetupJson(value => { const previous = JSON.parse(value || "{}"); return JSON.stringify({ ...previous, ...(pageNumber === 1 ? setup : {}), pages: { ...previous.pages, [pageNumber]: setup } }); }); setSetupStep(null); setPan({ x: 48, y: 46 }); window.history.replaceState({}, "", `/projects/${projectId}/prints/${printId}`); } catch (cause) { setError(cause instanceof Error ? cause.message : "Print setup could not be saved."); } finally { setSavingSetup(false); } }
  async function downloadPdf() {
    if (exportingPdf || !kind || !print || setupStep || !blueprintActive) return;
    setExportingPdf(true); setError("");
    try {
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ orientation: "landscape", unit: "pt", format: [ARCH_D_HEIGHT_POINTS, ARCH_D_WIDTH_POINTS], compress: true });
      const pageCount = kind === "pdf" ? pdfRef.current?.numPages || 0 : 1;
      if (!pageCount) throw new Error("The uploaded print is not ready.");
      // Capture every page from this render; never switch the editor's active page during export.
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      setExportPage(pageNumber);
      await new Promise<void>(resolve => window.setTimeout(resolve, 0));
      const savedSetup = parseSetup(pageSetupJson(setupJson, pageNumber));
      const rotation = savedSetup.rotation;
      const placements = pageItems(allPlacements, pageNumber);
      const doorPackages = pageItems(allDoorPackages, pageNumber);
      const fovWalls = pageItems(allFovWalls, pageNumber);
      const lineRuns = pageItems(allLineRuns, pageNumber);
      const photos = pageItems(allPhotos, pageNumber);
      const printPhotos = photos.filter(photo => !photo.targetDeviceId || !placements.some(placement => placement.id === photo.targetDeviceId));
      const expandedIds = new Set(doorPackages.filter(item => item.displayMode === "devices").map(item => item.id));
      const sharedVisiblePlacements = placements.filter(placement => !placement.doorPackageId || expandedIds.has(placement.doorPackageId));
      const legendItems = buildLegendItems(placements);
      const sourcePage = kind === "pdf" ? await pdfRef.current!.getPage(pageNumber) : null;
      const baseViewport = sourcePage?.getViewport({ scale: PDF_BASE_SCALE, rotation });
      const turned = rotation === 90 || rotation === 270;
      const baseSize = baseViewport ? { width: baseViewport.width, height: baseViewport.height } : { width: (turned ? imageRef.current?.height : imageRef.current?.width) || 0, height: (turned ? imageRef.current?.width : imageRef.current?.height) || 0 };
      if (!baseSize.width || !baseSize.height) throw new Error(`Page ${pageNumber} could not be rendered.`);
      const crop = savedSetup.crop || fullCrop;
      const cropPixels = { x: crop.x * baseSize.width, y: crop.y * baseSize.height, w: crop.w * baseSize.width, h: crop.h * baseSize.height };
      const titleBlockHeight = Math.max(TITLE_BLOCK_HEIGHT, 32 + Math.ceil(legendItems.length / LEGEND_COLUMNS) * LEGEND_ROW_HEIGHT);
      const contentWidthBase = cropPixels.w + SHEET_MARGIN * 2;
      const contentHeightBase = cropPixels.h + SHEET_MARGIN * 2 + TITLE_BLOCK_GAP + titleBlockHeight;
      const sheetWidthBase = Math.max(contentWidthBase, contentHeightBase * 1.5);
      const sheetHeightBase = sheetWidthBase / 1.5;
      const planOffsetX = (sheetWidthBase - cropPixels.w) / 2;
      const planOffsetY = SHEET_MARGIN + (sheetHeightBase - contentHeightBase) / 2;
      const titleBlockX = SHEET_MARGIN, titleBlockY = planOffsetY + cropPixels.h + TITLE_BLOCK_GAP, titleBlockWidth = sheetWidthBase - SHEET_MARGIN * 2;
      // Bound canvas memory for large sheets, and release each page before rendering the next.
      const exportScale = Math.min(2, Math.sqrt(20000000 / Math.max(sheetWidthBase * sheetHeightBase, baseSize.width * baseSize.height)), 14000 / Math.max(sheetWidthBase, sheetHeightBase, baseSize.width, baseSize.height));
      const planCanvas = document.createElement("canvas");
      const planContext = planCanvas.getContext("2d", { alpha: false });
      if (!planContext) throw new Error("The print could not be rendered.");
      if (kind === "pdf" && pdfRef.current) {
        const page = sourcePage!;
        const viewport = page.getViewport({ scale: PDF_BASE_SCALE * exportScale, rotation });
        planCanvas.width = Math.ceil(viewport.width); planCanvas.height = Math.ceil(viewport.height);
        planContext.fillStyle = "#fff"; planContext.fillRect(0, 0, planCanvas.width, planCanvas.height);
        await page.render({ canvas: planCanvas, canvasContext: planContext, viewport }).promise;
      } else if (imageRef.current) {
        const image = imageRef.current;
        planCanvas.width = Math.ceil(baseSize.width * exportScale); planCanvas.height = Math.ceil(baseSize.height * exportScale);
        planContext.fillStyle = "#fff"; planContext.fillRect(0, 0, planCanvas.width, planCanvas.height); planContext.save(); planContext.scale(exportScale, exportScale);
        if (rotation === 90) { planContext.translate(baseSize.width, 0); planContext.rotate(Math.PI / 2); } else if (rotation === 180) { planContext.translate(baseSize.width, baseSize.height); planContext.rotate(Math.PI); } else if (rotation === 270) { planContext.translate(0, baseSize.height); planContext.rotate(-Math.PI / 2); }
        planContext.imageSmoothingEnabled = true; planContext.imageSmoothingQuality = "high"; planContext.drawImage(image, 0, 0); planContext.restore();
      } else throw new Error("The uploaded print is not ready.");

      const output = document.createElement("canvas");
      output.width = Math.ceil(sheetWidthBase * exportScale); output.height = Math.ceil(sheetHeightBase * exportScale);
      const context = output.getContext("2d");
      if (!context) throw new Error("The PDF canvas could not be created.");
      context.scale(exportScale, exportScale); context.fillStyle = "#fff"; context.fillRect(0, 0, sheetWidthBase, sheetHeightBase);
      context.drawImage(planCanvas, cropPixels.x * exportScale, cropPixels.y * exportScale, cropPixels.w * exportScale, cropPixels.h * exportScale, planOffsetX, planOffsetY, cropPixels.w, cropPixels.h);

      const fovCanvas = renderFovExport(cropPixels, sharedVisiblePlacements, fovWalls, savedSetup.pixelsPerFoot || FOV_PIXELS_PER_FOOT, exportScale);
      context.drawImage(fovCanvas, planOffsetX, planOffsetY, cropPixels.w, cropPixels.h);
      if (showFovWalls) {
        context.save(); context.translate(planOffsetX - cropPixels.x, planOffsetY - cropPixels.y); context.strokeStyle = "#ed6c2d"; context.lineWidth = 4; context.lineCap = "round";
        for (const wall of fovWalls) { context.beginPath(); context.moveTo(wall.x1, wall.y1); context.lineTo(wall.x2, wall.y2); context.stroke(); }
        context.restore();
      }
      drawLineRunsExport(context, lineRuns, cropPixels, savedSetup.pixelsPerFoot, planOffsetX, planOffsetY);

      const catalogImages = new Map<string, HTMLImageElement>();
      const catalogSources = [...new Set([...placements.map((placement) => catalogForPlacement(placement) ? photoForPlacement(placement) : null), ...printPhotos.map((photo) => photo.url)].filter((source): source is string => !!source))];
      await Promise.all(catalogSources.map(async (source) => { const image = await loadExportImage(source); if (image) catalogImages.set(source, image); }));
      context.save(); context.beginPath(); context.rect(planOffsetX, planOffsetY, cropPixels.w, cropPixels.h); context.clip();
      for (const placement of sharedVisiblePlacements) {
        const catalog = catalogForPlacement(placement); if (!catalog) continue;
        const size = clamp(58 * (placement.iconScale || 100) / 100, MIN_RENDERED_ICON_SIZE, 180);
        const x = planOffsetX + placement.x - cropPixels.x, y = planOffsetY + placement.y - cropPixels.y;
        const deviceImage = catalogImages.get(photoForPlacement(placement));
        if (deviceImage) {
          context.save(); context.shadowColor = "rgba(0,0,0,.25)"; context.shadowBlur = 3; context.shadowOffsetY = 2;
          context.drawImage(deviceImage, x - size / 2, y - size / 2, size, size); context.restore();
        }
        const statusDetails = deviceInstallStatusDetails[placement.installStatus];
        context.save(); context.beginPath(); context.arc(x + size / 2 - 3, y - size / 2 + 3, 5, 0, Math.PI * 2); context.fillStyle = statusDetails.color; context.fill(); context.lineWidth = 2; context.strokeStyle = "#fff"; context.stroke(); context.restore();
        if (showDeviceLabels) { context.font = "700 8px Arial"; const labelWidth = context.measureText(placement.label).width + 8; context.fillStyle = "rgba(255,255,255,.94)"; context.fillRect(x - labelWidth / 2, y + size / 2 + 3, labelWidth, 13); context.fillStyle = "#10273b"; context.textAlign = "center"; context.textBaseline = "middle"; context.fillText(placement.label, x, y + size / 2 + 9.5); }
      }
      for (const doorPackage of doorPackages.filter((item) => item.displayMode === "package" || !placements.some((placement) => placement.doorPackageId === item.id))) {
        const size = clamp(58 * (doorPackage.iconScale || 100) / 100, MIN_RENDERED_ICON_SIZE, 150), x = planOffsetX + doorPackage.x - cropPixels.x, y = planOffsetY + doorPackage.y - cropPixels.y;
        context.fillStyle = "#344bb7"; context.strokeStyle = "#fff"; context.lineWidth = 3; context.fillRect(x - size / 2, y - size / 2, size, size); context.strokeRect(x - size / 2, y - size / 2, size, size);
        context.fillStyle = "#fff"; context.font = `900 ${Math.max(5, size * .3)}px Arial`; context.textAlign = "center"; context.textBaseline = "middle"; context.fillText("DP", x, y);
        const memberCount = placements.filter((item) => item.doorPackageId === doorPackage.id).length; context.beginPath(); context.arc(x + size / 2 - 2, y - size / 2 + 2, 9, 0, Math.PI * 2); context.fillStyle = "#10273b"; context.fill(); context.fillStyle = "#fff"; context.font = "900 7px Arial"; context.fillText(String(memberCount), x + size / 2 - 2, y - size / 2 + 2);
        if (showDeviceLabels) drawExportMarkerLabel(context, doorPackage.label, x, y + size / 2 + 10);
      }
      for (const photo of printPhotos) {
        const size = 52, x = planOffsetX + photo.x - cropPixels.x, y = planOffsetY + photo.y - cropPixels.y, photoImage = catalogImages.get(photo.url);
        context.fillStyle = "#fff"; context.strokeStyle = "#087cf7"; context.lineWidth = 3; context.fillRect(x - size / 2, y - size / 2, size, size); context.strokeRect(x - size / 2, y - size / 2, size, size);
        if (photoImage) drawContainedImage(context, photoImage, x - size / 2 + 2, y - size / 2 + 2, size - 4, size - 4);
        if (showDeviceLabels) drawExportMarkerLabel(context, photo.title, x, y + size / 2 + 10);
      }
      context.restore();

      context.strokeStyle = "#0a3153"; context.lineWidth = 2; context.strokeRect(planOffsetX, planOffsetY, cropPixels.w, cropPixels.h);
      const logo = await loadExportImage(project?.companyLogoUrl || "/brand/lowvolt-studio-master.png");
      drawExportTitleBlock(context, { x: titleBlockX, y: titleBlockY, width: titleBlockWidth, height: titleBlockHeight, logo, project, printName: print.name, pageNumber, pageCount, pixelsPerFoot: savedSetup.pixelsPerFoot, legendItems, legendImages: catalogImages });

      if (pageNumber > 1) pdf.addPage([ARCH_D_HEIGHT_POINTS, ARCH_D_WIDTH_POINTS], "landscape");
      const pdfWidth = pdf.internal.pageSize.getWidth(), pdfHeight = pdf.internal.pageSize.getHeight();
      const availablePdfWidth = pdfWidth - ARCH_D_MARGIN_POINTS * 2, availablePdfHeight = pdfHeight - ARCH_D_MARGIN_POINTS * 2;
      const pdfScale = Math.min(availablePdfWidth / output.width, availablePdfHeight / output.height);
      const renderedPdfWidth = output.width * pdfScale, renderedPdfHeight = output.height * pdfScale;
      pdf.setProperties({ title: print.name || "LowVolt Studio blueprint", subject: "ARCH D 24 x 36 low-voltage blueprint" });
      pdf.addImage(output.toDataURL("image/jpeg", .93), "JPEG", (pdfWidth - renderedPdfWidth) / 2, (pdfHeight - renderedPdfHeight) / 2, renderedPdfWidth, renderedPdfHeight, undefined, "FAST");
      planCanvas.width = 0; planCanvas.height = 0;
      output.width = 0; output.height = 0;
      fovCanvas.width = 0; fovCanvas.height = 0;
      }
      const pageSuffix = pageCount > 1 ? "-all-pages" : "";
      const fileName = `${print.name || "lowvolt-blueprint"}${pageSuffix}`.replace(/[^a-z0-9_-]+/gi, "-").replace(/^-+|-+$/g, "") || "lowvolt-blueprint";
      pdf.save(`${fileName}.pdf`);
    } catch (cause) { setError(cause instanceof Error ? `PDF could not be created: ${cause.message}` : "PDF could not be created."); }
    finally { setExportingPdf(false); setExportPage(0); }
  }

  const activePrintDocument: PrintDocumentKind | null = printView === "blueprint" ? null : printView;

  return <main className={`blueprint-editor ${activePrintDocument ? "document-view" : ""} ${mobileToolsOpen ? "mobile-tools-open" : ""} ${mobileLibraryOpen ? "mobile-library-open" : ""}`}>
    <header className="editor-header">
      <div className="editor-brand"><Image src="/brand/lowvolt-studio-app-icon.png" alt="" width={36} height={36} priority unoptimized /><div><strong>LowVolt Studio</strong><span>{project?.name || "Loading project…"}</span></div></div>
      <div className="editor-document"><b>{print?.name || "Opening print…"}</b><span>{project?.siteName || project?.address || "Blueprint workspace"}</span></div>
      <div className="editor-account"><span>{userName}</span><Link href={`/projects/${projectId}`} onClick={event => void leaveEditor(event, `/projects/${projectId}`)}>{leavingEditor ? "Saving…" : "Exit print"}</Link></div>
    </header>
    <nav className="print-section-tabs" role="tablist" aria-label="Print sections">
      <button type="button" role="tab" className={printView === "blueprint" ? "active" : ""} aria-selected={printView === "blueprint"} onClick={() => setPrintView("blueprint")}>Blueprint</button>
      <button type="button" role="tab" className={printView === "scopeOfWork" ? "active" : ""} aria-selected={printView === "scopeOfWork"} onClick={() => setPrintView("scopeOfWork")}>Scope of Work <span>{print?.scopeOfWork ? "DOC" : "NEW"}</span></button>
      <button type="button" role="tab" className={printView === "systemInfo" ? "active" : ""} aria-selected={printView === "systemInfo"} onClick={() => setPrintView("systemInfo")}>Notes <span>{print?.systemInfo ? "DOC" : "NEW"}</span></button>
    </nav>
    <div className="editor-toolbar" aria-label="Blueprint tools">
      <div className="tool-group primary-tools"><button aria-label="Select devices" className={mode === "select" ? "active" : ""} onClick={() => setMode("select")} disabled={!!setupStep}>↖ <span>Select</span></button><button aria-label="Pan print" className={mode === "pan" ? "active" : ""} onClick={() => setMode("pan")} disabled={!!setupStep}>✋ <span>Pan print</span></button><button aria-label="Measure cable run" className={mode === "measure" ? "active measure-tool" : "measure-tool"} onClick={toggleMeasureMode} disabled={!!setupStep || !editable} title={!editable ? "Designer access is required to add line runs" : savedSetup.pixelsPerFoot ? "Measure a multi-segment cable run" : "Set the print scale, then measure a cable run"}>⌁ <span>{savedSetup.pixelsPerFoot ? "Measure run" : "Set scale & measure"}</span></button></div>
      <div className="tool-group zoom-tools"><button aria-label="Zoom out" onClick={() => changeZoom(zoom - 10)} disabled={zoom <= MIN_ZOOM}>−</button><b>{zoom}%</b><button aria-label="Zoom in" onClick={() => changeZoom(zoom + 10)} disabled={zoom >= MAX_ZOOM}>＋</button><button onClick={resetView}>Fit print</button></div>
      {editable && <div className="tool-group icon-size-tools"><label><span>All icons</span><input aria-label="Resize all icons on this print" type="range" min={MIN_ICON_SCALE} max={MAX_ICON_SCALE} step="10" value={allIconScale} disabled={!!setupStep || !placements.length} onChange={(event) => resizeAllIcons(Number(event.target.value))} /><b>{allIconScale}%</b></label></div>}
      <div className="tool-group label-tools"><button type="button" className={showDeviceLabels ? "active" : ""} aria-pressed={showDeviceLabels} onClick={() => setShowDeviceLabels((visible) => !visible)} disabled={!!setupStep} title={`${showDeviceLabels ? "Hide" : "Show"} all device labels`}><b>Aa</b><span>Device labels</span></button></div>
      <div className="tool-group wall-visibility-tools"><label title="Show or hide wall lines on the print and PDF. Walls still block camera coverage when hidden."><input type="checkbox" checked={showFovWalls} disabled={!!setupStep} onChange={event => toggleWallVisibility(event.target.checked)} /><span>Show wall blockers</span><b>{fovWalls.length}</b></label></div>
      <div className="tool-group door-package-view-tools" role="group" aria-label="Door package display for this print">
        <span className="tool-label">Door packages</span>
        <button type="button" className={printDoorPackageDisplayMode === "package" ? "active" : ""} aria-pressed={printDoorPackageDisplayMode === "package"} disabled={!!setupStep || !doorPackages.length} title="Show one icon for each door package" onClick={() => setPrintDoorPackageDisplayMode("package")}><b>DP</b><span>Package icons</span></button>
        <button type="button" className={printDoorPackageDisplayMode === "devices" ? "active" : ""} aria-pressed={printDoorPackageDisplayMode === "devices"} disabled={!!setupStep || !doorPackages.length} title="Show every device in each door package" onClick={() => setPrintDoorPackageDisplayMode("devices")}><b>•••</b><span>All devices</span></button>
      </div>
      <div className="tool-group field-media-tools">{canManagePhotos && <button type="button" onClick={() => openPhotoDialog(null)} disabled={!!setupStep}>📷 <span>Add print photo</span></button>}{editable && <button type="button" onClick={() => setDoorPackageOpen(true)} disabled={!!setupStep}>▣ <span>Door package</span></button>}</div>
      {pageCount > 1 && <div className="tool-group page-tools"><button aria-label="Previous print page" onClick={() => switchPage(pageNumber - 1)} disabled={pageNumber === 1 || !!setupStep || savingSetup || photoUploading || !!statusSaving}>‹</button><select aria-label="Print page" value={pageNumber} disabled={!!setupStep || savingSetup || photoUploading || !!statusSaving} onChange={event => switchPage(Number(event.target.value))}>{Array.from({ length: pageCount }, (_, index) => <option key={index + 1} value={index + 1}>Page {index + 1} of {pageCount}</option>)}</select><button aria-label="Next print page" onClick={() => switchPage(pageNumber + 1)} disabled={pageNumber === pageCount || !!setupStep || savingSetup || photoUploading || !!statusSaving}>›</button></div>}
      {savedSetup.pixelsPerFoot && !setupStep && <div className="scale-status">Scale set · {savedSetup.pixelsPerFoot.toFixed(2)} px/ft</div>}
      <div className="tool-group export-tools"><span className="sheet-size-badge">ARCH D · 24 × 36</span><button className="download-pdf" onClick={() => void downloadPdf()} disabled={!blueprintActive || loading || exportingPdf}>{exportingPdf ? `Exporting ${exportPage}/${pageCount}…` : "↓ Download PDF (all pages)"}</button><Link className="toolbar-report-link" href={`/projects/${projectId}?tab=reports`} onClick={event => void leaveEditor(event, `/projects/${projectId}?tab=reports`)}>▤ Reports</Link></div>
      <button type="button" className="mobile-tools-toggle" aria-expanded={mobileToolsOpen} onClick={() => setMobileToolsOpen((open) => !open)}>{mobileToolsOpen ? "Done" : "⋯ Tools"}</button>
      <div className={`editor-save-state ${saveStatus === "Save failed" ? "failed" : ""}`}>{saveStatus === "Saved" ? "✓ " : ""}{saveStatus}</div>
    </div>
    <div className={`editor-body ${editable ? "" : "library-hidden"}`}>
      {editable && <aside className="device-library">
        <div className="mobile-library-bar">
          <button type="button" className="mobile-library-toggle" aria-expanded={mobileLibraryOpen} onClick={() => setMobileLibraryOpen((open) => !open)}>{mobileLibraryOpen ? "▾ Hide devices" : "＋ Add devices"}</button>
          <button type="button" className="mobile-ai-button" disabled={!editable || !!setupStep || !blueprintActive} onClick={() => setAiAssistOpen(true)}>✦ AI Assist</button>
        </div>
        <div className="library-heading"><p>Device Library</p><span>Drag onto the print</span></div>
        <button type="button" className="ai-assist-button" disabled={!editable || !!setupStep || !blueprintActive} onClick={() => setAiAssistOpen(true)}><b>✦ AI Assist</b><span>Add &amp; label devices from a description or documents</span></button>
        <div className="mobile-library-navigation">
          <label><span>System</span><select aria-label="Choose device system" value={activeSystem} onChange={(event) => { setActiveSystem(event.target.value); setMobileTypeId(""); setSearch(""); }}>{systems.map((system) => <option key={system.id} value={system.id}>{system.name}</option>)}</select></label>
          <label><span>Device type</span><select aria-label="Choose device type" value={activeMobileTypeId} onChange={(event) => setMobileTypeId(event.target.value)}>{groups.map((group) => <optgroup key={group} label={group}>{filteredTypes.filter((type) => type.group === group).map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}</optgroup>)}</select></label>
          <button type="button" aria-label="Create custom device" disabled={!editable || !!setupStep} onClick={() => setCustomDeviceOpen(true)}>＋</button>
        </div>
        <div className="system-tabs">{systems.map((system) => <button key={system.id} className={activeSystem === system.id ? "active" : ""} onClick={() => { setActiveSystem(system.id); setMobileTypeId(""); setSearch(""); }}>{system.name}{(system.id === "av" || system.id === "specialty") && <small>NEW</small>}</button>)}</div>
        <div className="catalog-update-note"><b>Industry library expanded</b><span>Access, intrusion, fire, network, power, AV, paging, nurse call and public-safety radio devices include visible product photos.</span></div>
        <div className="library-create-tools"><button type="button" className="door-package-button" disabled={!editable || !!setupStep} onClick={() => setDoorPackageOpen(true)}>▣ Door Package</button><button type="button" className="custom-device-button" disabled={!editable || !!setupStep} onClick={() => setCustomDeviceOpen(true)}>＋ Custom Device</button></div>
        <input aria-label="Search devices, manufacturers, and models" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Device, manufacturer, or model…" />
        <div className="device-products">{groups.map((group) => <section className={`library-group ${filteredTypes.some((type) => type.group === group && type.id === activeMobileTypeId) ? "" : "mobile-group-hidden"}`} key={group}><h3>{group}</h3><div className="device-grid">{filteredTypes.filter((type) => type.group === group).flatMap((type) => type.subtypes.map((subtype) => libraryTile(type, subtype, type.id === activeMobileTypeId ? "" : "mobile-type-hidden")))}</div></section>)}{customLibraryDevices.length > 0 && <section className="library-group"><h3>Custom devices</h3><div className="device-grid">{customLibraryDevices.map((item) => { const catalog = catalogForPlacement(item)!; return libraryTile(catalog.type, { ...catalog.subtype, id: item.id }); })}</div></section>}</div>
        <p className="library-drag-hint">{selectedDoorPackage ? `Drag devices onto ${selectedDoorPackage.label} to add them to the package.` : "Drag a device onto its exact location. Drop it on a door package to group it."}</p>
      </aside>}
      <section
        ref={stageRef}
        className={`blueprint-stage mode-${mode} ${setupStep ? "setup-active" : ""} ${draggingLibrary ? "drop-ready" : ""}`}
        onPointerDown={startPan}
        onPointerMove={movePan}
        onPointerUp={endStagePointer}
        onPointerCancel={endStagePointer}
        onDragOver={(event) => { if (editable && !setupStep) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; } }}
        onDrop={dropLibraryDevice}
      >
        {draggingLibrary && <div className="device-drop-target">Drop on the blueprint or a door package</div>}
        {setupStep && <div className="initial-setup-bar"><div className="setup-steps"><span className={setupStep === "crop" ? "active" : "done"}>1 Crop & Rotate</span><i>›</i><span className={setupStep === "scale" ? "active" : ""}>2 Set Scale</span><i>›</i><span>3 Blueprint</span></div>{setupStep === "crop" ? <div className="setup-actions"><button onClick={() => rotateDraft(-90)}>↶ Rotate left</button><button onClick={() => rotateDraft(90)}>↷ Rotate right</button><button onClick={() => setCropDraft(fullCrop)}>Reset crop</button><button className="primary" onClick={() => { if (cropDraft.w < .02 || cropDraft.h < .02) setError("Drag a larger crop area on the print."); else { setError(""); setSetupStep("scale"); setScalePoints([]); } }}>Next: Set Scale</button></div> : <div className="setup-actions"><button onClick={() => { setSetupStep("crop"); setScalePoints([]); }}>← Back</button><label>Known distance <input value={scaleFeet} onChange={(event) => setScaleFeet(event.target.value)} inputMode="decimal" placeholder="Feet" /></label><button className="primary" onClick={() => void finishSetup(false)} disabled={savingSetup}>Set Scale & Finish</button><button onClick={() => void finishSetup(true)} disabled={savingSetup}>Skip Scale</button></div>}</div>}
        {loading && <div className="editor-loading"><span /><b>Preparing blueprint workspace…</b></div>}
        {error && !setupStep && <div className="editor-error"><b>Print could not open</b><span>{error}</span><Link href={`/projects/${projectId}`}>Return to project</Link></div>}
        <div ref={sheetRef} className={`blueprint-sheet ${blueprintActive ? "formatted" : ""}`} style={{ transform: `translate(${pan.x}px, ${pan.y}px)`, width: sheetWidthBase * viewScale, height: sheetHeightBase * viewScale }}>
          <div ref={planRef} className="blueprint-plan-window" style={{ left: planOffsetX * viewScale, top: planOffsetY * viewScale, width: cropPixels.w * viewScale, height: cropPixels.h * viewScale }}>
            <canvas ref={canvasRef} aria-label={print?.name || "Project blueprint"} style={{ left: -cropPixels.x * viewScale, top: -cropPixels.y * viewScale, width: baseSize.width * viewScale, height: baseSize.height * viewScale }} />
            {setupStep === "crop" && <div className="crop-layer" onPointerDown={startCrop} onPointerMove={moveCrop} onPointerUp={endCrop} onPointerCancel={endCrop}><div className="crop-selection" style={{ left: `${cropDraft.x * 100}%`, top: `${cropDraft.y * 100}%`, width: `${cropDraft.w * 100}%`, height: `${cropDraft.h * 100}%` }}><i className="tl"/><i className="tr"/><i className="bl"/><i className="br"/></div></div>}
            {setupStep === "scale" && <div className="scale-layer" onPointerDown={addScalePoint}>{scalePoints.map((point, index) => <span key={index} style={{ left: point.x * viewScale, top: point.y * viewScale }}>{index + 1}</span>)}{scalePoints.length === 2 && <svg viewBox={`0 0 ${baseSize.width} ${baseSize.height}`} preserveAspectRatio="none"><line x1={scalePoints[0].x} y1={scalePoints[0].y} x2={scalePoints[1].x} y2={scalePoints[1].y} /></svg>}</div>}
          </div>
          {!setupStep && <div className="device-layer" style={{ left: planOffsetX * viewScale, top: planOffsetY * viewScale, width: cropPixels.w * viewScale, height: cropPixels.h * viewScale }}>
            <svg className="fov-layer" viewBox={`0 0 ${cropPixels.w} ${cropPixels.h}`} preserveAspectRatio="none" aria-hidden="true">
              <defs>{visiblePlacements.filter((placement) => getFovHeads(placement).some((head) => head.enabled)).map((placement) => <mask key={placement.id} id={`fov-wall-mask-${placement.id}`} maskUnits="userSpaceOnUse" x="0" y="0" width={cropPixels.w} height={cropPixels.h}>
                <rect x="0" y="0" width={cropPixels.w} height={cropPixels.h} fill="white" />
                {fovWalls.map((wall) => <polygon key={wall.id} points={wallShadowPoints(placement, wall, cropPixels)} fill="black" />)}
              </mask>)}</defs>
              {visiblePlacements.flatMap((placement) => getFovHeads(placement).filter((head) => head.enabled).map((head) => {
                const x = placement.x - cropPixels.x, y = placement.y - cropPixels.y;
                const range = clamp(head.range * (savedSetup.pixelsPerFoot || FOV_PIXELS_PER_FOOT), 40, 1600);
                return <path key={`${placement.id}-${head.number}`} d={fovSectorPath(x, y, range, head.angle, head.rotation)} mask={`url(#fov-wall-mask-${placement.id})`} className="fov-shape" style={{ fill: colorWithAlpha(head.color, .2), stroke: colorWithAlpha(head.color, .82) }} />;
              }))}
              {(showFovWalls ? fovWalls : []).map((wall) => <line key={wall.id} className="fov-wall-line" x1={wall.x1 - cropPixels.x} y1={wall.y1 - cropPixels.y} x2={wall.x2 - cropPixels.x} y2={wall.y2 - cropPixels.y} />)}
              {wallDraft && <line className="fov-wall-line draft" x1={wallDraft.x1 - cropPixels.x} y1={wallDraft.y1 - cropPixels.y} x2={wallDraft.x2 - cropPixels.x} y2={wallDraft.y2 - cropPixels.y} />}
            </svg>
            <svg className="line-run-layer" viewBox={`0 0 ${cropPixels.w} ${cropPixels.h}`} preserveAspectRatio="none" aria-label={`${lineRunsForDisplay.length} measured line runs`}>
              {lineRunsForDisplay.map((run) => {
                const points = run.points.map((point) => `${point.x - cropPixels.x},${point.y - cropPixels.y}`).join(" ");
                const baseFeet = savedSetup.pixelsPerFoot ? lineRunDistance(run.points, savedSetup.pixelsPerFoot) : 0;
                const totalFeet = baseFeet * (1 + run.overagePercent / 100);
                const last = run.points[run.points.length - 1];
                return <g key={run.id} className={run.id === lineRunDraft?.id ? "draft" : "saved"} style={{ color: sanitizeLineRunColor(run.color) }}>
                  {run.points.length > 1 && <polyline points={points} />}
                  {run.points.map((point, index) => <circle key={`${run.id}-point-${index}`} cx={point.x - cropPixels.x} cy={point.y - cropPixels.y} r="5" />)}
                  {run.points.slice(1).map((point, index) => {
                    const previous = run.points[index];
                    const segmentFeet = savedSetup.pixelsPerFoot ? Math.hypot(point.x - previous.x, point.y - previous.y) / savedSetup.pixelsPerFoot : 0;
                    return <text key={`${run.id}-segment-${index}`} className="line-run-segment-label" x={(point.x + previous.x) / 2 - cropPixels.x} y={(point.y + previous.y) / 2 - cropPixels.y - 7} textAnchor="middle">{formatLineRunFeet(segmentFeet)}</text>;
                  })}
                  {last && run.points.length > 1 && <text className="line-run-total-label" x={last.x - cropPixels.x + 9} y={last.y - cropPixels.y - 10}>{run.name} · {formatLineRunFeet(totalFeet)} total ({run.overagePercent}% over)</text>}
                </g>;
              })}
            </svg>
            {doorPackages.filter((item) => item.displayMode === "package" || !placements.some((placement) => placement.doorPackageId === item.id)).map((doorPackage) => {
              const memberCount = placements.filter((item) => item.doorPackageId === doorPackage.id).length;
              const packageSize = clamp(58 * (doorPackage.iconScale || 100) / 100 * viewScale, MIN_RENDERED_ICON_SIZE, 150);
              return <button key={doorPackage.id} type="button" data-door-package-id={doorPackage.id} aria-label={`Open ${doorPackage.label} door package with ${memberCount} devices`} className={`door-package-marker ${selectedDoorPackageId === doorPackage.id ? "selected" : ""} ${movingMarkerId === doorPackage.id ? "moving" : ""}`} style={{ left: (doorPackage.x - cropPixels.x) * viewScale, top: (doorPackage.y - cropPixels.y) * viewScale, width: packageSize, height: packageSize }} onClick={(event) => { event.stopPropagation(); setSelectedDoorPackageId(doorPackage.id); setSelectedId(null); setSelectedPhotoId(null); }} onPointerDown={(event) => startMarkerPointer(event, "door", doorPackage)} onPointerMove={moveMarker} onPointerUp={endMarker} onPointerCancel={endMarker}>
                <span className="door-package-glyph" style={{ fontSize: Math.max(5, packageSize * .3) }}>DP</span><b>{memberCount}</b>{showDeviceLabels && <em>{doorPackage.label}</em>}
              </button>;
            })}
            {printPhotos.map((photo) => {
              const photoSize = clamp(54 * viewScale, 30, 120);
              return <button key={photo.id} type="button" data-photo-id={photo.id} aria-label={`Open photo ${photo.title}`} className={`print-photo-marker ${selectedPhotoId === photo.id ? "selected" : ""} ${movingMarkerId === photo.id ? "moving" : ""}`} style={{ left: (photo.x - cropPixels.x) * viewScale, top: (photo.y - cropPixels.y) * viewScale, width: photoSize, height: photoSize }} onClick={(event) => { event.stopPropagation(); setSelectedPhotoId(photo.id); setSelectedId(null); setSelectedDoorPackageId(null); }} onPointerDown={(event) => startMarkerPointer(event, "photo", photo)} onPointerMove={moveMarker} onPointerUp={endMarker} onPointerCancel={endMarker}>
                <Image src={photo.url} alt="" fill sizes="80px" draggable={false} unoptimized /><span>📷</span>{showDeviceLabels && <em>{photo.title}</em>}
              </button>;
            })}
            {visiblePlacements.map((placement) => {
              const catalog = catalogForPlacement(placement);
              if (!catalog) return null;
              const deviceSize = clamp(58 * (placement.iconScale || 100) / 100 * viewScale, MIN_RENDERED_ICON_SIZE, 180);
              const statusDetails = deviceInstallStatusDetails[placement.installStatus];
              return <button key={placement.id} type="button" data-placement-id={placement.id} aria-label={`Select ${placement.label}. Status: ${statusDetails.label}`} className={`placed-device status-${placement.installStatus.toLowerCase().replace("_", "-")} ${selectedId === placement.id ? "selected" : ""} ${movingId === placement.id ? "moving" : ""}`} style={{ left: (placement.x - cropPixels.x) * viewScale, top: (placement.y - cropPixels.y) * viewScale, width: deviceSize, height: deviceSize }} onClick={(event) => { event.stopPropagation(); setMode("select"); if (selectedId !== placement.id) setActiveFovHead(1); setSelectedId(placement.id); }} onPointerDown={(event) => startDevicePointer(event, placement)} onPointerMove={moveDevice} onPointerUp={endDevicePointer} onPointerCancel={endDevicePointer}>
                <Image src={photoForPlacement(placement)} alt={`${placement.manufacturer || catalog.type.name} ${placement.model || catalog.subtype.name}`} fill sizes="80px" draggable={false} unoptimized /><span className="device-status-dot" style={{ backgroundColor: statusDetails.color }} title={statusDetails.label} />{showDeviceLabels && <em>{placement.label}</em>}
              </button>;
            })}
            {editable && selected && selectedCatalog?.subtype.fov && getFovHeads(selected).filter((head) => head.enabled).map((head) => {
              const range = clamp(head.range * (savedSetup.pixelsPerFoot || FOV_PIXELS_PER_FOOT), 40, 1600);
              const direction = head.rotation * Math.PI / 180;
              return <button key={head.number} type="button" className={`fov-drag-handle ${activeFovHead === head.number ? "active" : ""}`} aria-label={`Drag to aim and resize ${selectedHasDualFov ? `camera head ${head.number}` : "camera"} FOV`} title={`Drag to aim and resize FOV${selectedHasDualFov ? ` ${head.number}` : ""}`} style={{ left: (selected.x + Math.cos(direction) * range - cropPixels.x) * viewScale, top: (selected.y + Math.sin(direction) * range - cropPixels.y) * viewScale, backgroundColor: head.color, boxShadow: `0 2px 9px rgba(0,45,85,.5),0 0 0 2px ${head.color}` }} onPointerDown={(event) => startFovDrag(event, selected, head.number)} onPointerMove={moveFovDrag} onPointerUp={endFovDrag} onPointerCancel={endFovDrag}><span>{selectedHasDualFov ? head.number : "↔"}</span></button>;
            })}
            {drawingFovWall && <div className="fov-wall-draw-layer" role="application" aria-label="Draw multiple FOV wall blockers" onPointerDown={startFovWall} onPointerMove={moveFovWall} onPointerUp={endFovWall} onPointerCancel={cancelFovWall}><span>Drag across each wall · {fovWalls.length} blocker{fovWalls.length === 1 ? "" : "s"} added</span></div>}
            {mode === "measure" && <div className="line-run-draw-layer" role="application" aria-label="Click points along the cable path" onPointerDown={addLineRunPoint}><span>Click each turn in the run · {lineRunDraft?.points.length || 0} point{lineRunDraft?.points.length === 1 ? "" : "s"}</span></div>}
          </div>}
          {blueprintActive && <>
            <div className="blueprint-frame" style={{ left: planOffsetX * viewScale, top: planOffsetY * viewScale, width: cropPixels.w * viewScale, height: cropPixels.h * viewScale }} />
            <div className="sheet-title-block" style={{ left: titleBlockX * viewScale, top: titleBlockY * viewScale, width: titleBlockWidth, height: titleBlockHeight, transform: `scale(${viewScale})` }}>
              <div className="sheet-brand"><Image src={project?.companyLogoUrl || "/brand/lowvolt-studio-master.png"} alt={project?.companyLogoUrl ? `${project.companyName || "Company"} logo` : "LowVolt Studio"} width={190} height={72} unoptimized /><span>{project?.companyLogoUrl ? (project.companyName || "Company workspace") : "Design Every Connection."}</span></div>
              <div className="sheet-project-info"><div><span>PROJECT</span><b>{project?.name || "Untitled project"}</b></div><div><span>SITE</span><b>{project?.siteName || "Site name"}</b></div><div><span>ADDRESS</span><b>{project?.address || "Address not entered"}</b></div><div><span>COMPANY</span><b>{project?.companyName || "LowVolt Studio"}</b></div></div>
              <div className="sheet-print-info"><div><span>PRINT NAME</span><b>{print?.name || "Blueprint"}</b></div><div><span>SHEET</span><b>{pageCount > 1 ? `${pageNumber} / ${pageCount}` : "1"}</b></div><div><span>SCALE</span><b>{savedSetup.pixelsPerFoot ? `${savedSetup.pixelsPerFoot.toFixed(2)} px / ft` : "NOT SET"}</b></div></div>
              <div className="sheet-legend"><strong>DEVICE LEGEND</strong><div>{legendItems.length ? legendItems.map((item) => <span key={`${item.abbreviation}-${item.name}`}><Image src={item.photo} alt="" width={25} height={16} unoptimized /><b>{item.name}</b><em>{item.count}</em></span>) : <p>Drag devices onto the print to build the legend.</p>}</div></div>
            </div>
          </>}
        </div>
        {setupStep && <div className="setup-hint">{setupStep === "crop" ? "Drag a box around the area to keep. Hold at any edge to auto-scroll." : scalePoints.length < 2 ? `Click ${scalePoints.length ? "the second" : "the first"} end of a known measurement.` : "Enter the real distance in feet, then finish setup."}{error && <b>{error}</b>}</div>}
        {!setupStep && <div className="canvas-hint">{mode === "measure" ? "Click the start, every turn, and the end of the cable path · Use Undo point to correct the route" : editable ? "Drag a device from the library onto the print · Tap a device to select it, then drag it to move · Drag anywhere else to move the print · Pinch or use the mouse wheel to zoom" : role === "TECHNICIAN" ? "Select a device to update field status · Drag blank areas to move the print · Pinch to zoom" : "Select a device to review its field status · Drag blank areas to move the print · Pinch to zoom"}</div>}
        {mode === "measure" && !setupStep && <aside className="line-run-panel" aria-label="Line run measurement" onPointerDown={(event) => event.stopPropagation()}>
          <div className="line-run-panel-heading"><span><small>LINE RUN TOOL</small><b>{editingLineRunId ? "Edit measured run" : "Measure cable distance"}</b></span><button type="button" aria-label="Close line run tool" onClick={() => setMode("select")}>×</button></div>
          {!lineRunDraft ? <div className="line-run-empty"><b>Click the first point on the print</b><span>Continue clicking at every turn, then save the run. The default wire overage is {DEFAULT_LINE_RUN_OVERAGE}%.</span></div> : <>
            <div className="line-run-fields"><label>Run name<input value={lineRunDraft.name} maxLength={80} onChange={(event) => setLineRunDraft({ ...lineRunDraft, name: event.target.value })} /></label><label>Overage<input type="number" min="0" max="100" step="1" inputMode="decimal" value={lineRunDraft.overagePercent} onChange={(event) => setLineRunDraft({ ...lineRunDraft, overagePercent: clamp(Number(event.target.value) || 0, 0, 100) })} /><span>%</span></label><label>Line color<input type="color" value={sanitizeLineRunColor(lineRunDraft.color)} onChange={(event) => setLineRunDraft({ ...lineRunDraft, color: sanitizeLineRunColor(event.target.value) })} /></label></div>
            <div className="line-run-totals"><span><small>Measured</small><b>{formatLineRunFeet(draftBaseFeet)}</b></span><span><small>Overage</small><b>+ {formatLineRunFeet(draftOverageFeet)}</b></span><span><small>Cable total</small><b>{formatLineRunFeet(draftTotalFeet)}</b></span></div>
            <small className="line-run-progress">{lineRunDraft.points.length < 2 ? "Add the end point to calculate this run." : `${lineRunDraft.points.length - 1} segment${lineRunDraft.points.length === 2 ? "" : "s"} measured.`}</small>
            <div className="line-run-actions"><button type="button" disabled={!lineRunDraft.points.length} onClick={() => setLineRunDraft({ ...lineRunDraft, points: lineRunDraft.points.slice(0, -1) })}>↶ Undo point</button><button type="button" onClick={cancelLineRunDraft}>Cancel</button><button type="button" className="primary" disabled={lineRunDraft.points.length < 2} onClick={saveLineRun}>{editingLineRunId ? "Update run" : "Save run"}</button></div>
          </>}
          {!!lineRuns.length && <div className="saved-line-runs"><strong>Saved runs <span>{lineRuns.length}</span></strong>{lineRuns.map((run) => { const feet = savedSetup.pixelsPerFoot ? lineRunDistance(run.points, savedSetup.pixelsPerFoot) * (1 + run.overagePercent / 100) : 0; return <div key={run.id}><button type="button" onClick={() => editLineRun(run)}><i style={{ backgroundColor: run.color }} /><span><b>{run.name}</b><small>{formatLineRunFeet(feet)} · {run.overagePercent}% over</small></span></button><button type="button" aria-label={`Delete ${run.name}`} onClick={() => deleteLineRun(run.id)}>×</button></div>; })}</div>}
        </aside>}
        {selectedDoorPackage && !selected && !selectedPhoto && !setupStep && <div className="device-popover door-package-popover" role="dialog" aria-label={`${selectedDoorPackage.label} door package`} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
          <div className="door-package-heading"><span className="door-package-glyph">DP</span><span><b>{selectedDoorPackage.label}</b><small>{placements.filter((item) => item.doorPackageId === selectedDoorPackage.id).length} grouped devices · {selectedDoorPackage.displayMode === "devices" ? "all devices shown" : "package icon shown"}</small></span><button type="button" aria-label="Close door package" onClick={() => setSelectedDoorPackageId(null)}>×</button></div>
          {editable && <div className="door-package-fields"><label>Package ID<input value={selectedDoorPackage.label} maxLength={30} onChange={(event) => setDoorPackages((items) => items.map((item) => item.id === selectedDoorPackage.id ? { ...item, label: event.target.value } : item))} /></label><label>Package name<input value={selectedDoorPackage.name} maxLength={80} onChange={(event) => setDoorPackages((items) => items.map((item) => item.id === selectedDoorPackage.id ? { ...item, name: event.target.value } : item))} /></label></div>}
          {editable && <label>Location name<input aria-label="Door package location name" value={selectedDoorPackage.locationName || ""} maxLength={120} placeholder="Example: Lobby entrance / Room 101" onChange={event => setDoorPackages(items => items.map(item => item.id === selectedDoorPackage.id ? { ...item, locationName: event.target.value } : item))} /></label>}
          {editable && <label className="device-size-control door-package-size-control"><span>Package icon size <b>{selectedDoorPackage.iconScale}%</b></span><input aria-label="Door package icon size" type="range" min={MIN_ICON_SCALE} max={MAX_ICON_SCALE} step="10" value={selectedDoorPackage.iconScale} onChange={(event) => { const iconScale = clamp(Number(event.target.value), MIN_ICON_SCALE, MAX_ICON_SCALE); setDoorPackages(items => items.map(item => item.id === selectedDoorPackage.id ? { ...item, iconScale } : item)); }} /></label>}
          {editable && <DoorPackageDisplayChoice value={selectedDoorPackage.displayMode} compact onChange={(displayMode) => setDoorPackages((items) => items.map((item) => item.id === selectedDoorPackage.id ? { ...item, displayMode } : item))} />}
          <div className="door-package-drop-zone" data-door-package-id={selectedDoorPackage.id} onDragOver={(event) => { if (editable) { event.preventDefault(); event.dataTransfer.dropEffect = "copy"; } }} onDrop={dropLibraryDevice}><b>Drop devices into this package</b><span>Drag a Device Library item here to add it to this package.</span></div>
          <div className="door-package-members">{placements.filter((item) => item.doorPackageId === selectedDoorPackage.id).length ? placements.filter((item) => item.doorPackageId === selectedDoorPackage.id).map((placement) => { const catalog = catalogForPlacement(placement); if (!catalog) return null; const status = deviceInstallStatusDetails[placement.installStatus]; return <button type="button" key={placement.id} onClick={() => { setSelectedId(placement.id); setSelectedPhotoId(null); }}><Image src={photoForPlacement(placement)} alt="" width={38} height={38} unoptimized /><span><b>{placement.label}</b><small>{placement.model || catalog.subtype.name}</small></span><i style={{ backgroundColor: status.color }} title={status.label} /></button>; }) : <p>No devices yet. Drag devices here from the library.</p>}</div>
          {editable && <div className="package-template-save"><button type="button" disabled={templateSaving || !placements.some(item => item.doorPackageId === selectedDoorPackage.id)} onClick={() => void savePackageTemplate(selectedDoorPackage)}>{templateSaving ? "Saving package…" : "Save as reusable package"}</button>{templateMessage && <p role="status">{templateMessage}</p>}{templateError && <p role="alert">{templateError}</p>}</div>}
          {editable && <div className="door-package-actions"><button type="button" onClick={() => setCustomDeviceOpen(true)}>＋ Custom device</button><button type="button" className="delete-device" onClick={() => deleteDoorPackage(selectedDoorPackage)}>Delete package</button></div>}
        </div>}
        {selectedPhoto && !setupStep && <div className="device-popover photo-popover" role="dialog" aria-label={`${selectedPhoto.title} photo`} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
          <div><span className="photo-popover-thumb"><Image src={selectedPhoto.url} alt="" fill sizes="80px" unoptimized /></span><span><b>{selectedPhoto.title}</b><small>{selectedPhoto.targetDeviceId ? "Device photo" : "Print photo"}</small></span><button type="button" aria-label="Close photo" onClick={() => setSelectedPhotoId(null)}>×</button></div>
          <div className="photo-popover-preview"><Image src={selectedPhoto.url} alt={selectedPhoto.title} fill sizes="320px" unoptimized /></div>
          <label>Photo title<input value={selectedPhoto.title} disabled={!canManagePhotos} maxLength={100} onChange={(event) => setPhotos((items) => items.map((item) => item.id === selectedPhoto.id ? { ...item, title: event.target.value } : item))} onBlur={(event) => { const title = event.currentTarget.value.trim() || "Site photo"; setPhotos((items) => items.map((item) => item.id === selectedPhoto.id ? { ...item, title } : item)); void patchPhoto(selectedPhoto.id, { title }); }} /></label>
          <label>Attached to<select value={selectedPhoto.targetDeviceId || ""} disabled={!canManagePhotos} onChange={(event) => { const target = placements.find((item) => item.id === event.target.value); const changes = target ? { targetDeviceId: target.id, x: target.x, y: target.y } : { targetDeviceId: null }; setPhotos((items) => items.map((item) => item.id === selectedPhoto.id ? { ...item, ...changes } : item)); void patchPhoto(selectedPhoto.id, changes); }}><option value="">Print</option>{placements.map((placement) => <option key={placement.id} value={placement.id}>{placement.label}</option>)}</select></label>
          <small className="photo-meta">Added by {selectedPhoto.uploadedBy} · {new Date(selectedPhoto.createdAt).toLocaleString()}</small>
          {photoError && <small className="custom-image-error">{photoError}</small>}
          {canManagePhotos && <button type="button" className="delete-device" onClick={() => void deletePhoto(selectedPhoto.id)}>Delete photo</button>}
        </div>}
        {selected && selectedCatalog?.subtype.fov && !setupStep && editable && <div className={`device-popover fov-popover ${expandedPopoverId === selected.id ? "expanded" : "compact"}`} style={fovPopupStyle} role="dialog" aria-label={`Adjust FOV for ${selected.label}`} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
          <div><Image src={photoForPlacement(selected)} alt="" width={34} height={34} unoptimized /><span><b>Adjust FOV · {selected.label}</b><small>{selectedCatalog.subtype.name}</small></span><button type="button" aria-label="Close FOV popup" onClick={() => { setSelectedId(null); setDrawingFovWall(false); setWallDraft(null); }}>×</button></div>
          <DeviceStatusControl placement={selected} canUpdate={canUpdateStatus} saving={statusSaving === selected.id} error={statusError} onChange={(status) => void updateDeviceStatus(selected, status)} /><button type="button" className="popover-expand-toggle" aria-expanded={expandedPopoverId === selected.id} onClick={() => setExpandedPopoverId(expandedPopoverId === selected.id ? null : selected.id)}>{expandedPopoverId === selected.id ? "Show less" : "Show details"}</button>
          {selected.typeId === "camera" && <CameraPreview key={`${selected.id}:${selected.manufacturer}:${selected.model}:${activeFovHead}`} manufacturer={selected.manufacturer} model={selected.model} label={selected.label} angle={getFovHead(selected, selectedHasDualFov ? activeFovHead : 1).angle} distance={getFovHead(selected, selectedHasDualFov ? activeFovHead : 1).range} head={selectedHasDualFov ? activeFovHead : undefined} panoramic={selected.subtypeId.includes("fisheye") || selected.subtypeId.includes("multisensor") || selected.subtypeId.includes("thermal") || getFovHead(selected, selectedHasDualFov ? activeFovHead : 1).angle >= 180} onApply={editable ? (angle, distance) => { updateSelectedFov(selectedHasDualFov ? activeFovHead : 1, "angle", angle); updateSelectedFov(selectedHasDualFov ? activeFovHead : 1, "range", distance); } : undefined} />}
          <DevicePhotoSection photos={photos.filter((item) => item.targetDeviceId === selected.id)} canAdd={canManagePhotos} onAdd={() => openPhotoDialog(selected.id)} onOpen={(photoId) => { setSelectedPhotoId(photoId); setSelectedId(null); }} />
          <div className="fov-quick">
            {selectedHasDualFov && <div className="fov-head-tabs" role="tablist" aria-label="Dual-head camera FOV"><button type="button" role="tab" aria-selected={activeFovHead === 1} className={activeFovHead === 1 ? "active" : ""} onClick={() => setActiveFovHead(1)}><i style={{ backgroundColor: getFovHead(selected, 1).color }} />Head 1</button><button type="button" role="tab" aria-selected={activeFovHead === 2} className={activeFovHead === 2 ? "active" : ""} onClick={() => setActiveFovHead(2)}><i style={{ backgroundColor: getFovHead(selected, 2).color }} />Head 2</button></div>}
            {selectedFovHead && <>
              <div className="fov-heading"><b>{selectedHasDualFov ? `Head ${selectedFovHead.number} coverage` : "Coverage"}</b><label><input type="checkbox" checked={selectedFovHead.enabled} disabled={!editable} onChange={(event) => updateSelectedFov(selectedFovHead.number, "enabled", event.target.checked)} /> Show FOV</label></div>
              {selectedFovHead.enabled && <small className="fov-drag-note">Drag the matching colored handle on the print to aim and resize.</small>}
              {selectedFovHead.enabled && <div className="fov-controls">
                <label><span>Width <b>{selectedFovHead.angle}°</b></span><div><input aria-label={`FOV ${selectedFovHead.number} width slider`} type="range" min="15" max="360" value={selectedFovHead.angle} disabled={!editable} onChange={(event) => updateSelectedFov(selectedFovHead.number, "angle", Number(event.target.value))} /><input aria-label={`FOV ${selectedFovHead.number} width degrees`} type="number" min="15" max="360" value={selectedFovHead.angle} disabled={!editable} onChange={(event) => updateSelectedFov(selectedFovHead.number, "angle", clamp(Number(event.target.value), 15, 360))} /></div></label>
                <label><span>Range <b>{selectedFovHead.range} ft</b></span><div><input aria-label={`FOV ${selectedFovHead.number} range slider`} type="range" min="5" max="250" value={selectedFovHead.range} disabled={!editable} onChange={(event) => updateSelectedFov(selectedFovHead.number, "range", Number(event.target.value))} /><input aria-label={`FOV ${selectedFovHead.number} range feet`} type="number" min="5" max="250" value={selectedFovHead.range} disabled={!editable} onChange={(event) => updateSelectedFov(selectedFovHead.number, "range", clamp(Number(event.target.value), 5, 250))} /></div></label>
                <label><span>Direction <b>{selectedFovHead.rotation}°</b></span><div><input aria-label={`FOV ${selectedFovHead.number} direction slider`} type="range" min="0" max="359" value={selectedFovHead.rotation} disabled={!editable} onChange={(event) => updateSelectedFov(selectedFovHead.number, "rotation", Number(event.target.value))} /><input aria-label={`FOV ${selectedFovHead.number} direction degrees`} type="number" min="0" max="359" value={selectedFovHead.rotation} disabled={!editable} onChange={(event) => updateSelectedFov(selectedFovHead.number, "rotation", clamp(Number(event.target.value), 0, 359))} /></div></label>
                <label className="fov-color-control"><span>Color <b>{selectedFovHead.color.toUpperCase()}</b></span><input aria-label={`FOV ${selectedFovHead.number} color`} type="color" value={selectedFovHead.color} disabled={!editable} onChange={(event) => updateSelectedFov(selectedFovHead.number, "color", sanitizeFovColor(event.target.value, selectedFovHead.color))} /></label>
                <button type="button" className="fov-reset" disabled={!editable} onClick={() => { updateSelectedFov(selectedFovHead.number, "angle", selectedCatalog.subtype.angle || 90); updateSelectedFov(selectedFovHead.number, "range", selectedCatalog.subtype.range || 30); updateSelectedFov(selectedFovHead.number, "rotation", selectedFovHead.number === 2 ? 180 : 0); }}>Reset FOV</button>
              </div>}
            </>}
          </div>
          <details className="fov-wall-details"><summary>Wall blockers <span>{fovWalls.length}</span></summary><div className="fov-wall-tools">
            <label><input type="checkbox" checked={showFovWalls} onChange={(event) => toggleWallVisibility(event.target.checked)} /> Show wall blockers on print & PDF</label>
            <button type="button" className={drawingFovWall ? "active" : ""} disabled={!editable} onClick={() => { setDrawingFovWall((value) => !value); setWallDraft(null); wallDrag.current = null; }}>{drawingFovWall ? `Done drawing (${fovWalls.length})` : "+ Draw wall blockers"}</button>
            <div className="fov-wall-actions"><button type="button" disabled={!editable || !fovWalls.length} onClick={() => setFovWalls((items) => items.slice(0, -1))}>Undo wall</button><button type="button" disabled={!editable || !fovWalls.length} onClick={() => setFovWalls([])}>Clear walls</button></div>
            <small>Draw as many blockers as needed. Coverage behind every wall stays blocked even when its line is hidden.</small>
          </div></details>
          {(selected.typeId === "patch-panel" || selected.typeId === "data-jack") && <label>Quantity<input aria-label="Device quantity" type="number" min="1" max="10000" step="1" value={deviceQuantity(selected)} onChange={event => updateSelected({ quantity: Math.max(1, Math.min(10000, Math.floor(Number(event.target.value)))) })} /></label>}<DeviceWireFields quantity={deviceQuantity(selected)} value={selected.wireEstimate} onChange={wireEstimate => updateSelected({ wireEstimate })} measuredRuns={savedSetup.pixelsPerFoot ? lineRuns.map(run => ({ id: run.id, name: run.name, feet: lineRunDistance(run.points, savedSetup.pixelsPerFoot!) })) : []} /><details className="device-details"><summary>Device details & icon size</summary><label>Device ID<input value={selected.label} onChange={(event) => updateSelected({ label: event.target.value })} /></label><label>Location name<input aria-label="Device location name" value={selected.locationName || ""} maxLength={120} disabled={!editable} placeholder="Room or area; blank uses door package location" onChange={event => updateSelected({ locationName: event.target.value })} /></label><label>Door package<select value={selected.doorPackageId || ""} onChange={(event) => assignSelectedToDoorPackage(event.target.value)}><option value="">Not grouped</option>{doorPackages.map((doorPackage) => <option key={doorPackage.id} value={doorPackage.id}>{doorPackage.label} · {doorPackage.name}</option>)}</select></label><label className="device-size-control"><span>Icon size <b>{selected.iconScale}%</b></span><input aria-label="Device icon size" type="range" min={MIN_ICON_SCALE} max={MAX_ICON_SCALE} step="10" value={selected.iconScale} disabled={!editable} onChange={(event) => updateSelected({ iconScale: Number(event.target.value) })} /></label><div className="device-popover-row"><label>Manufacturer<select value={selected.manufacturer} onChange={(event) => updateSelected({ manufacturer: event.target.value, model: "" })}><option value="">Select manufacturer</option>{selectedProducts.map((option) => <option key={option.manufacturer} value={option.manufacturer}>{option.manufacturer}</option>)}</select></label><label>Model<select value={selected.model} onChange={(event) => updateSelected({ model: event.target.value })} disabled={!selected.manufacturer}><option value="">Select model</option>{selectedModels.map((model) => <option key={model} value={model}>{model}</option>)}</select></label></div><button className="delete-device" onClick={() => deleteDevice(selected)}>Delete device</button></details>
        </div>}
        {selected && selectedCatalog && !selectedCatalog.subtype.fov && !setupStep && editable && <div className={`device-popover ${expandedPopoverId === selected.id ? "expanded" : "compact"}`} role="dialog" aria-label={`${selected.label} device settings`} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
          <div><Image src={photoForPlacement(selected)} alt="" width={48} height={48} unoptimized /><span><b>{selected.label}</b><small>{selectedCatalog.subtype.name}</small></span><button onClick={() => setSelectedId(null)}>×</button></div>
          <DeviceStatusControl placement={selected} canUpdate={canUpdateStatus} saving={statusSaving === selected.id} error={statusError} onChange={(status) => void updateDeviceStatus(selected, status)} /><button type="button" className="popover-expand-toggle" aria-expanded={expandedPopoverId === selected.id} onClick={() => setExpandedPopoverId(expandedPopoverId === selected.id ? null : selected.id)}>{expandedPopoverId === selected.id ? "Show less" : "Show details"}</button>
          {selected.typeId === "camera" && <CameraPreview key={`${selected.id}:${selected.manufacturer}:${selected.model}:${activeFovHead}`} manufacturer={selected.manufacturer} model={selected.model} label={selected.label} angle={getFovHead(selected, selectedHasDualFov ? activeFovHead : 1).angle} distance={getFovHead(selected, selectedHasDualFov ? activeFovHead : 1).range} head={selectedHasDualFov ? activeFovHead : undefined} panoramic={selected.subtypeId.includes("fisheye") || selected.subtypeId.includes("multisensor") || selected.subtypeId.includes("thermal") || getFovHead(selected, selectedHasDualFov ? activeFovHead : 1).angle >= 180} onApply={editable ? (angle, distance) => { updateSelectedFov(selectedHasDualFov ? activeFovHead : 1, "angle", angle); updateSelectedFov(selectedHasDualFov ? activeFovHead : 1, "range", distance); } : undefined} />}
          <DevicePhotoSection photos={photos.filter((item) => item.targetDeviceId === selected.id)} canAdd={canManagePhotos} onAdd={() => openPhotoDialog(selected.id)} onOpen={(photoId) => { setSelectedPhotoId(photoId); setSelectedId(null); }} />
          <label>Device ID<input value={selected.label} onChange={(event) => updateSelected({ label: event.target.value })} /></label><label>Location name<input aria-label="Device location name" value={selected.locationName || ""} maxLength={120} disabled={!editable} placeholder="Room or area; blank uses door package location" onChange={event => updateSelected({ locationName: event.target.value })} /></label>
          <label>Door package<select value={selected.doorPackageId || ""} onChange={(event) => assignSelectedToDoorPackage(event.target.value)}><option value="">Not grouped</option>{doorPackages.map((doorPackage) => <option key={doorPackage.id} value={doorPackage.id}>{doorPackage.label} · {doorPackage.name}</option>)}</select></label>
          <label className="device-size-control"><span>Icon size <b>{selected.iconScale}%</b></span><input aria-label="Device icon size" type="range" min={MIN_ICON_SCALE} max={MAX_ICON_SCALE} step="10" value={selected.iconScale} disabled={!editable} onChange={(event) => updateSelected({ iconScale: Number(event.target.value) })} /></label>
          <div className="device-popover-row"><label>Manufacturer<select value={selected.manufacturer} onChange={(event) => updateSelected({ manufacturer: event.target.value, model: "" })}><option value="">Select manufacturer</option>{selectedProducts.map((option) => <option key={option.manufacturer} value={option.manufacturer}>{option.manufacturer}</option>)}</select></label><label>Model<select value={selected.model} onChange={(event) => updateSelected({ model: event.target.value })} disabled={!selected.manufacturer}><option value="">Select model</option>{selectedModels.map((model) => <option key={model} value={model}>{model}</option>)}</select></label></div>
          {(selected.typeId === "patch-panel" || selected.typeId === "data-jack") && <label>Quantity<input aria-label="Device quantity" type="number" min="1" max="10000" step="1" value={deviceQuantity(selected)} onChange={event => updateSelected({ quantity: Math.max(1, Math.min(10000, Math.floor(Number(event.target.value)))) })} /></label>}<DeviceWireFields quantity={deviceQuantity(selected)} value={selected.wireEstimate} onChange={wireEstimate => updateSelected({ wireEstimate })} measuredRuns={savedSetup.pixelsPerFoot ? lineRuns.map(run => ({ id: run.id, name: run.name, feet: lineRunDistance(run.points, savedSetup.pixelsPerFoot!) })) : []} />
          <button className="delete-device" onClick={() => deleteDevice(selected)}>Delete device</button>
        </div>}
        {selected && selectedCatalog && !setupStep && !editable && <div className={`device-popover field-status-popover ${expandedPopoverId === selected.id ? "expanded" : "compact"}`} role="dialog" aria-label={`${selected.label} field status`} onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()}>
          <div><Image src={photoForPlacement(selected)} alt="" width={48} height={48} unoptimized /><span><b>{selected.label}</b><small>{selectedCatalog.subtype.name}</small></span><button type="button" aria-label="Close device status" onClick={() => { setSelectedId(null); setStatusError(""); }}>×</button></div>
          <DeviceStatusControl placement={selected} canUpdate={canUpdateStatus} saving={statusSaving === selected.id} error={statusError} onChange={(status) => void updateDeviceStatus(selected, status)} /><button type="button" className="popover-expand-toggle" aria-expanded={expandedPopoverId === selected.id} onClick={() => setExpandedPopoverId(expandedPopoverId === selected.id ? null : selected.id)}>{expandedPopoverId === selected.id ? "Show less" : "Show details"}</button>
          {selected.typeId === "camera" && <CameraPreview key={`${selected.id}:${selected.manufacturer}:${selected.model}:${activeFovHead}`} manufacturer={selected.manufacturer} model={selected.model} label={selected.label} angle={getFovHead(selected, selectedHasDualFov ? activeFovHead : 1).angle} distance={getFovHead(selected, selectedHasDualFov ? activeFovHead : 1).range} head={selectedHasDualFov ? activeFovHead : undefined} panoramic={selected.subtypeId.includes("fisheye") || selected.subtypeId.includes("multisensor") || selected.subtypeId.includes("thermal") || getFovHead(selected, selectedHasDualFov ? activeFovHead : 1).angle >= 180} onApply={editable ? (angle, distance) => { updateSelectedFov(selectedHasDualFov ? activeFovHead : 1, "angle", angle); updateSelectedFov(selectedHasDualFov ? activeFovHead : 1, "range", distance); } : undefined} />}
          <DevicePhotoSection photos={photos.filter((item) => item.targetDeviceId === selected.id)} canAdd={canManagePhotos} onAdd={() => openPhotoDialog(selected.id)} onOpen={(photoId) => { setSelectedPhotoId(photoId); setSelectedId(null); }} />
          <div className="field-device-details"><span>{selected.manufacturer || "Manufacturer not selected"}</span><b>{selected.model || selectedCatalog.subtype.name}</b>{role === "VIEWER" && <small>View-only access</small>}</div>
        </div>}
      </section>
    </div>
    <section className="print-document-page" role="tabpanel" aria-label={activePrintDocument === "scopeOfWork" ? "Scope of Work" : "Notes"}>
      {print && project && activePrintDocument && <PrintDocumentPanel projectId={projectId} printId={print.id} key={`${print.id}:${activePrintDocument}`} kind={activePrintDocument} document={print[activePrintDocument] || null} printContext={{ name: print.name, projectName: project.name, siteName: project.siteName, address: project.address, companyName: project.companyName }} canEdit={activePrintDocument === "systemInfo" ? canEditPrintNotes : editable} onSave={savePrintDocument} />}
    </section>
    {customDeviceOpen && <div className="custom-device-backdrop" role="presentation" onPointerDown={() => setCustomDeviceOpen(false)}>
      <form className="custom-device-dialog" role="dialog" aria-modal="true" aria-labelledby="custom-device-title" onPointerDown={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); addCustomDevice(); }}>
        <div className="custom-device-heading"><div><p>DEVICE LIBRARY</p><h2 id="custom-device-title">Create custom device</h2></div><button type="button" aria-label="Close custom device dialog" onClick={() => setCustomDeviceOpen(false)}>×</button></div>
        <div className="custom-device-form">
          <div className="custom-device-preview"><Image src={customPhoto || "/brand/lowvolt-studio-app-icon.png"} alt="Custom device preview" width={112} height={112} unoptimized /><span>{customAbbreviation.replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, 6) || "CST"}</span></div>
          <div className="custom-device-fields">
            <label>Device name<input value={customName} maxLength={60} required onChange={(event) => setCustomName(event.target.value)} placeholder="Example: Nurse Call Station" /></label>
            <label>Abbreviation<input value={customAbbreviation} maxLength={6} required onChange={(event) => setCustomAbbreviation(event.target.value.replace(/[^a-z0-9]/gi, "").toUpperCase())} placeholder="CST" /></label>
            <label className="custom-image-upload">Device image<input type="file" accept="image/*" onChange={(event) => void chooseCustomPhoto(event.target.files?.[0])} /><span>{customPhoto ? "Replace uploaded image" : "Upload PNG, JPG, or WebP"}</span></label>
            {customImageError && <small className="custom-image-error">{customImageError}</small>}
            <label className="custom-fov-choice"><input type="checkbox" checked={customHasFov} onChange={(event) => setCustomHasFov(event.target.checked)} /> This device needs adjustable FOV coverage</label>
          </div>
        </div>
        <div className="custom-device-actions"><button type="button" onClick={() => setCustomDeviceOpen(false)}>Cancel</button><button type="submit" className="primary">Create draggable device</button></div>
      </form>
    </div>}
    {aiAssistOpen && editable && <AiAssistPanel projectId={projectId} printId={printId} pageLabel={pageCount > 1 ? `PAGE ${pageNumber} OF ${pageCount}` : "THIS PRINT"} existingLabels={allPlacements.map((item) => item.label)} readPlan={readPlanForAi} onApply={applyAiSuggestions} onUndo={undoAiSuggestions} onClose={() => setAiAssistOpen(false)} />}
    {doorPackageOpen && <div className="custom-device-backdrop" role="presentation" onPointerDown={() => setDoorPackageOpen(false)}>
      <form className="custom-device-dialog door-package-dialog" role="dialog" aria-modal="true" aria-labelledby="door-package-title" onPointerDown={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); createDoorPackage(); }}>
        <div className="custom-device-heading"><div><p>BLUEPRINT GROUP</p><h2 id="door-package-title">Create door package</h2></div><button type="button" aria-label="Close door package dialog" onClick={() => setDoorPackageOpen(false)}>×</button></div>
        <div className="saved-package-picker"><label>Saved package<select value={templateId} disabled={templatesLoading} onChange={event => { const id = event.target.value; setTemplateId(id); const template = packageTemplates.find(item => item.id === id); if (template) { setDoorPackageName(template.name); setDoorPackageDisplayMode(template.displayMode); } }}><option value="">Create a new empty package</option>{packageTemplates.map(item => <option key={item.id} value={item.id}>{item.name} ({item.devices.length} devices)</option>)}</select></label>{templatesLoading ? <p role="status">Loading saved packages…</p> : <p>Saved packages are available across this workspace. Add devices to a package, then choose “Save as reusable package.”</p>}{templateId && <ul>{packageTemplates.find(item => item.id === templateId)?.devices.map((device, index) => <li key={index}>{device.customName || deviceTypes.find(type => type.id === device.typeId)?.name || device.typeId} · {device.manufacturer} {device.model}</li>)}</ul>}{templateError && <p role="alert">{templateError} <button type="button" onClick={() => void loadPackageTemplates()}>Retry</button></p>}</div>
        <div className="door-package-dialog-body"><div className="door-package-dialog-icon"><span className="door-package-glyph">DP</span><b>{doorPackageLabel || "D-01"}</b></div><div className="custom-device-fields"><label>Package ID<input value={doorPackageLabel} maxLength={30} required onChange={(event) => setDoorPackageLabel(event.target.value)} placeholder="D-01" /></label><label>Package name<input value={doorPackageName} maxLength={80} required onChange={(event) => setDoorPackageName(event.target.value)} placeholder="Single Door Package" /></label><DoorPackageDisplayChoice value={doorPackageDisplayMode} onChange={setDoorPackageDisplayMode} /><small>The package is placed in the center of the print. Drag it to the door, then add devices from the library.</small></div></div>
        <div className="custom-device-actions"><button type="button" onClick={() => setDoorPackageOpen(false)}>Cancel</button><button type="submit" className="primary">Create package</button></div>
      </form>
    </div>}
    {photoDialogOpen && <div className="custom-device-backdrop" role="presentation" onPointerDown={() => { if (!photoUploading) setPhotoDialogOpen(false); }}>
      <div className="custom-device-dialog photo-upload-dialog" role="dialog" aria-modal="true" aria-labelledby="photo-upload-title" onPointerDown={(event) => event.stopPropagation()}>
        <div className="custom-device-heading"><div><p>FIELD PHOTO</p><h2 id="photo-upload-title">Add a photo</h2></div><button type="button" aria-label="Close photo dialog" disabled={photoUploading} onClick={() => setPhotoDialogOpen(false)}>×</button></div>
        <div className="photo-upload-body"><label>Photo title<input value={photoTitle} maxLength={100} onChange={(event) => setPhotoTitle(event.target.value)} placeholder="Example: Door 101 existing condition" /></label><label>Attach to<select value={photoTargetDeviceId || ""} onChange={(event) => setPhotoTargetDeviceId(event.target.value || null)}><option value="">Print</option>{placements.map((placement) => <option key={placement.id} value={placement.id}>{placement.label}</option>)}</select></label><div className="photo-source-actions"><label className="photo-source-button"><input type="file" accept="image/png,image/jpeg,image/webp" disabled={photoUploading} onChange={(event) => void uploadPhoto(event.target.files?.[0])} /><span>↑ Upload photo</span></label><label className="photo-source-button camera"><input type="file" accept="image/*" capture="environment" disabled={photoUploading} onChange={(event) => void uploadPhoto(event.target.files?.[0])} /><span>📷 Take photo</span></label></div>{photoUploading && <small className="photo-upload-status">Saving photo…</small>}{photoError && <small className="custom-image-error">{photoError}</small>}<small>PNG, JPG, or WebP · maximum 20 MB</small></div>
      </div>
    </div>}
  </main>;
}

function DoorPackageDisplayChoice({ value, onChange, compact = false }: { value: DoorPackageDisplayMode; onChange: (value: DoorPackageDisplayMode) => void; compact?: boolean }) {
  return <fieldset className={`door-package-display-choice ${compact ? "compact" : ""}`}>
    <legend>{compact ? "Shown to all viewers" : "What should everyone see on the print?"}</legend>
    <label className={value === "package" ? "selected" : ""}>
      <input type="radio" name={compact ? "selected-door-package-display" : "new-door-package-display"} value="package" checked={value === "package"} onChange={() => onChange("package")} />
      <span><b>Door package icon</b><small>Show one DP icon with the grouped device count.</small></span>
    </label>
    <label className={value === "devices" ? "selected" : ""}>
      <input type="radio" name={compact ? "selected-door-package-display" : "new-door-package-display"} value="devices" checked={value === "devices"} onChange={() => onChange("devices")} />
      <span><b>All devices</b><small>Show every grouped device at its saved location.</small></span>
    </label>
  </fieldset>;
}

function DevicePhotoSection({ photos, canAdd, onAdd, onOpen }: { photos: PrintPhoto[]; canAdd: boolean; onAdd: () => void; onOpen: (photoId: string) => void }) {
  return <section className="device-photo-section" aria-label="Device photos"><div><span><small>PHOTOS</small><b>{photos.length ? `${photos.length} attached` : "No photos"}</b></span>{canAdd && <button type="button" onClick={onAdd}>＋ Add / take photo</button>}</div>{photos.length > 0 && <div className="device-photo-grid">{photos.map((photo) => <button type="button" key={photo.id} title={photo.title} onClick={() => onOpen(photo.id)}><Image src={photo.url} alt={photo.title} fill sizes="70px" unoptimized /></button>)}</div>}</section>;
}

function DeviceStatusControl({ placement, canUpdate, saving, error, onChange }: { placement: Placement; canUpdate: boolean; saving: boolean; error: string; onChange: (status: DeviceInstallStatus) => void }) {
  const details = deviceInstallStatusDetails[placement.installStatus];
  return <section className="device-status-control" aria-label="Device field status">
    <div className="device-status-heading"><span><small>FIELD STATUS</small><b style={{ color: details.color }}>{details.label}</b></span>{saving && <em>Saving…</em>}</div>
    <div className="device-status-options">{DEVICE_INSTALL_STATUSES.map((status) => {
      const option = deviceInstallStatusDetails[status];
      return <button key={status} type="button" className={placement.installStatus === status ? "active" : ""} aria-pressed={placement.installStatus === status} disabled={!canUpdate || saving} onClick={() => onChange(status)}><i style={{ backgroundColor: option.color }} /><span>{option.label}</span></button>;
    })}</div>
    {placement.statusUpdatedAt && <small className="device-status-meta">Updated {new Date(placement.statusUpdatedAt).toLocaleString()}{placement.statusUpdatedBy ? ` by ${placement.statusUpdatedBy}` : ""}</small>}
    {!canUpdate && <small className="device-status-meta">Status changes require Technician access or higher.</small>}
    {error && <small className="device-status-error">{error}</small>}
  </section>;
}

function catalogForPlacement(placement: Placement) {
  const known = findDeviceSubtype(placement.subtypeId);
  if (known) return known;
  if (placement.typeId !== "custom" || placement.subtypeId !== "custom-device") return null;
  const subtype: DeviceSubtype = { id: "custom-device", name: placement.customName || "Custom Device", photo: placement.customPhoto || "/brand/lowvolt-studio-app-icon.png", ...(placement.customHasFov ? { fov: true, angle: placement.fovAngle || 90, range: placement.fovRange || 30 } : {}) };
  const type: DeviceType = { id: "custom", name: "Custom Device", abbreviation: placement.customAbbreviation || "CST", system: "custom", group: "Custom Devices", subtypes: [subtype] };
  return { type, subtype };
}

function photoForPlacement(placement: Placement) {
  if (placement.typeId === "custom") return placement.customPhoto || "/brand/lowvolt-studio-app-icon.png";
  return productPhotoForDevice(placement.subtypeId, placement.manufacturer, placement.model);
}

function getFovHead(placement: Placement, number: FovHeadNumber): FovHead {
  if (number === 2) return {
    number,
    enabled: placement.fov2Enabled !== false,
    angle: placement.fov2Angle ?? placement.fovAngle ?? 90,
    range: placement.fov2Range ?? placement.fovRange ?? 30,
    rotation: placement.fov2Rotation ?? 180,
    color: sanitizeFovColor(placement.fov2Color, DEFAULT_FOV_2_COLOR),
  };
  return {
    number,
    enabled: placement.fovEnabled,
    angle: placement.fovAngle,
    range: placement.fovRange,
    rotation: placement.fovRotation,
    color: sanitizeFovColor(placement.fovColor, DEFAULT_FOV_COLOR),
  };
}

function getFovHeads(placement: Placement): FovHead[] {
  const heads = [getFovHead(placement, 1)];
  if (placement.subtypeId === "dual-head-camera" || placement.fov2Enabled !== undefined) heads.push(getFovHead(placement, 2));
  return heads;
}

function sanitizeFovColor(value: unknown, fallback: string) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
}

function sanitizeLineRunColor(value: unknown) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : LINE_RUN_COLORS[0];
}

function lineRunDistance(points: LineRunPoint[], pixelsPerFoot: number) {
  if (!Number.isFinite(pixelsPerFoot) || pixelsPerFoot <= 0) return 0;
  return points.slice(1).reduce((total, point, index) => total + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0) / pixelsPerFoot;
}

function formatLineRunFeet(value: number) {
  const rounded = Math.round(Math.max(0, Number.isFinite(value) ? value : 0) * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)} ft`;
}

function colorWithAlpha(color: string, alpha: number) {
  const normalized = sanitizeFovColor(color, DEFAULT_FOV_COLOR);
  const red = Number.parseInt(normalized.slice(1, 3), 16), green = Number.parseInt(normalized.slice(3, 5), 16), blue = Number.parseInt(normalized.slice(5, 7), 16);
  return `rgba(${red},${green},${blue},${clamp(alpha, 0, 1)})`;
}

async function resizeCustomImage(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (file.size > 20 * 1024 * 1024) throw new Error("Choose an image smaller than 20 MB.");
  const bitmap = await createImageBitmap(file), canvas = document.createElement("canvas"), size = 320;
  canvas.width = size; canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) { bitmap.close(); throw new Error("The image could not be prepared."); }
  const scale = Math.min(size / bitmap.width, size / bitmap.height), width = bitmap.width * scale, height = bitmap.height * scale;
  context.imageSmoothingEnabled = true; context.imageSmoothingQuality = "high"; context.drawImage(bitmap, (size - width) / 2, (size - height) / 2, width, height); bitmap.close();
  return canvas.toDataURL("image/png");
}

function loadExportImage(source: string) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new window.Image();
    image.onload = () => resolve(image); image.onerror = () => resolve(null); image.src = source;
  });
}

function drawLineRunsExport(context: CanvasRenderingContext2D, runs: LineRun[], crop: { x: number; y: number; w: number; h: number }, pixelsPerFoot: number | null, offsetX: number, offsetY: number) {
  if (!pixelsPerFoot || !runs.length) return;
  context.save(); context.beginPath(); context.rect(offsetX, offsetY, crop.w, crop.h); context.clip(); context.translate(offsetX - crop.x, offsetY - crop.y);
  for (const run of runs) {
    if (run.points.length < 2) continue;
    const color = sanitizeLineRunColor(run.color);
    context.beginPath(); context.moveTo(run.points[0].x, run.points[0].y);
    for (const point of run.points.slice(1)) context.lineTo(point.x, point.y);
    context.strokeStyle = color; context.lineWidth = 4; context.lineCap = "round"; context.lineJoin = "round"; context.stroke();
    context.fillStyle = "#fff"; context.strokeStyle = color; context.lineWidth = 3;
    for (const point of run.points) { context.beginPath(); context.arc(point.x, point.y, 5, 0, Math.PI * 2); context.fill(); context.stroke(); }
    context.font = "800 8px Arial"; context.textBaseline = "middle"; context.textAlign = "center"; context.lineWidth = 3; context.strokeStyle = "rgba(255,255,255,.96)"; context.fillStyle = color;
    for (let index = 1; index < run.points.length; index += 1) {
      const previous = run.points[index - 1], point = run.points[index];
      const segment = formatLineRunFeet(Math.hypot(point.x - previous.x, point.y - previous.y) / pixelsPerFoot);
      const x = (previous.x + point.x) / 2, y = (previous.y + point.y) / 2 - 8;
      context.strokeText(segment, x, y); context.fillText(segment, x, y);
    }
    const baseFeet = lineRunDistance(run.points, pixelsPerFoot), totalFeet = baseFeet * (1 + run.overagePercent / 100), last = run.points[run.points.length - 1];
    const label = `${run.name} · ${formatLineRunFeet(baseFeet)} + ${run.overagePercent}% = ${formatLineRunFeet(totalFeet)}`;
    context.font = "900 9px Arial"; context.textAlign = last.x > crop.x + crop.w * .66 ? "right" : "left";
    const labelX = last.x + (context.textAlign === "right" ? -9 : 9), labelY = clamp(last.y - 12, crop.y + 10, crop.y + crop.h - 10), labelWidth = context.measureText(label).width + 10;
    context.fillStyle = "rgba(255,255,255,.94)"; context.fillRect(context.textAlign === "right" ? labelX - labelWidth : labelX, labelY - 7, labelWidth, 14);
    context.fillStyle = color; context.fillText(label, labelX, labelY);
  }
  context.restore();
}

function renderFovExport(crop: { x: number; y: number; w: number; h: number }, placements: Placement[], walls: FovWall[], pixelsPerFoot: number, scale: number) {
  const width = Math.max(1, Math.ceil(crop.w * scale)), height = Math.max(1, Math.ceil(crop.h * scale));
  const master = document.createElement("canvas"), layer = document.createElement("canvas");
  master.width = layer.width = width; master.height = layer.height = height;
  const masterContext = master.getContext("2d"), layerContext = layer.getContext("2d");
  if (!masterContext || !layerContext) return master;
  for (const placement of placements) {
    for (const head of getFovHeads(placement).filter((item) => item.enabled)) {
      layerContext.setTransform(1, 0, 0, 1, 0, 0); layerContext.clearRect(0, 0, width, height); layerContext.setTransform(scale, 0, 0, scale, 0, 0);
      const x = placement.x - crop.x, y = placement.y - crop.y;
      const range = clamp(head.range * pixelsPerFoot, 40, 1600);
      traceFovSector(layerContext, x, y, range, head.angle, head.rotation);
      layerContext.fillStyle = colorWithAlpha(head.color, .2); layerContext.strokeStyle = colorWithAlpha(head.color, .82); layerContext.lineWidth = 2; layerContext.fill(); layerContext.stroke();
      layerContext.globalCompositeOperation = "destination-out";
      for (const wall of walls) { traceWallShadow(layerContext, placement, wall, crop); layerContext.fillStyle = "#000"; layerContext.fill(); }
      layerContext.globalCompositeOperation = "source-over";
      masterContext.drawImage(layer, 0, 0);
    }
  }
  return master;
}

function traceFovSector(context: CanvasRenderingContext2D, x: number, y: number, radius: number, angleValue: number, rotation: number) {
  const angle = clamp(angleValue, 15, 360), direction = rotation * Math.PI / 180;
  context.beginPath();
  if (angle >= 359) { context.arc(x, y, radius, 0, Math.PI * 2); context.closePath(); return; }
  const start = direction - angle * Math.PI / 360, end = direction + angle * Math.PI / 360;
  context.moveTo(x, y); context.lineTo(x + Math.cos(start) * radius, y + Math.sin(start) * radius); context.arc(x, y, radius, start, end); context.closePath();
}

function traceWallShadow(context: CanvasRenderingContext2D, camera: Placement, wall: FovWall, crop: { x: number; y: number; w: number; h: number }) {
  const far = Math.hypot(crop.w, crop.h) * 4;
  const extend = (x: number, y: number) => { const dx = x - camera.x, dy = y - camera.y, length = Math.max(1, Math.hypot(dx, dy)); return { x: x + dx / length * far, y: y + dy / length * far }; };
  const a = extend(wall.x1, wall.y1), b = extend(wall.x2, wall.y2);
  context.beginPath(); context.moveTo(wall.x1 - crop.x, wall.y1 - crop.y); context.lineTo(wall.x2 - crop.x, wall.y2 - crop.y); context.lineTo(b.x - crop.x, b.y - crop.y); context.lineTo(a.x - crop.x, a.y - crop.y); context.closePath();
}

function drawExportTitleBlock(context: CanvasRenderingContext2D, options: { x: number; y: number; width: number; height: number; logo: HTMLImageElement | null; project: ProjectPayload["project"]; printName: string; pageNumber: number; pageCount: number; pixelsPerFoot: number | null; legendItems: { abbreviation: string; name: string; count: number; photo: string }[]; legendImages: Map<string, HTMLImageElement> }) {
  const { x, y, width, height, logo, project, printName, pageNumber, pageCount, pixelsPerFoot, legendItems, legendImages } = options;
  const brandWidth = width * .22, projectWidth = width * .30, printWidth = width * .16, legendWidth = width - brandWidth - projectWidth - printWidth;
  context.save(); context.fillStyle = "#fff"; context.fillRect(x, y, width, height); context.strokeStyle = "#0a3153"; context.lineWidth = 2; context.strokeRect(x, y, width, height);
  context.beginPath(); context.moveTo(x + brandWidth, y); context.lineTo(x + brandWidth, y + height); context.moveTo(x + brandWidth + projectWidth, y); context.lineTo(x + brandWidth + projectWidth, y + height); context.moveTo(x + brandWidth + projectWidth + printWidth, y); context.lineTo(x + brandWidth + projectWidth + printWidth, y + height); context.stroke();
  if (logo) {
    const maxWidth = Math.max(30, brandWidth - 22), maxHeight = 52, ratio = logo.naturalWidth / Math.max(1, logo.naturalHeight);
    const logoWidth = Math.min(maxWidth, maxHeight * ratio), logoHeight = logoWidth / ratio;
    context.drawImage(logo, x + (brandWidth - logoWidth) / 2, y + 17, logoWidth, logoHeight);
  }
  const brandCaption = project?.companyLogoUrl ? (project.companyName || "Company workspace").toUpperCase() : "DESIGN EVERY CONNECTION.";
  context.fillStyle = "#0478dc"; context.font = "900 7px Arial"; context.textAlign = "center"; context.textBaseline = "alphabetic"; context.fillText(fitCanvasText(context, brandCaption, Math.max(20, brandWidth - 18)), x + brandWidth / 2, y + height - 17);
  const projectX = x + brandWidth, halfProject = projectWidth / 2, halfHeight = height / 2;
  drawExportField(context, projectX, y, halfProject, halfHeight, "PROJECT", project?.name || "Untitled project");
  drawExportField(context, projectX + halfProject, y, halfProject, halfHeight, "SITE", project?.siteName || "Site name");
  drawExportField(context, projectX, y + halfHeight, halfProject, halfHeight, "ADDRESS", project?.address || "Address not entered");
  drawExportField(context, projectX + halfProject, y + halfHeight, halfProject, halfHeight, "COMPANY", project?.companyName || "LowVolt Studio");
  const printX = projectX + projectWidth, rowHeight = height / 3;
  drawExportField(context, printX, y, printWidth, rowHeight, "PRINT NAME", printName || "Blueprint");
  drawExportField(context, printX, y + rowHeight, printWidth, rowHeight, "SHEET", pageCount > 1 ? `${pageNumber} / ${pageCount}` : "1");
  drawExportField(context, printX, y + rowHeight * 2, printWidth, rowHeight, "SCALE", pixelsPerFoot ? `${pixelsPerFoot.toFixed(2)} PX / FT` : "NOT SET");
  const legendX = printX + printWidth;
  context.fillStyle = "#075c9f"; context.font = "900 8px Arial"; context.textAlign = "left"; context.fillText("DEVICE LEGEND", legendX + 9, y + 14);
  const columnWidth = legendWidth / LEGEND_COLUMNS;
  for (const [index, item] of legendItems.entries()) {
    const column = index % LEGEND_COLUMNS, row = Math.floor(index / LEGEND_COLUMNS), itemX = legendX + column * columnWidth + 8, itemY = y + 22 + row * LEGEND_ROW_HEIGHT;
    context.fillStyle = "#eaf6ff"; context.strokeStyle = "#1577b9"; context.lineWidth = 1; context.fillRect(itemX, itemY, 28, 16); context.strokeRect(itemX, itemY, 28, 16);
    const legendImage = legendImages.get(item.photo);
    if (legendImage) drawContainedImage(context, legendImage, itemX + 1, itemY + 1, 26, 14);
    else { context.fillStyle = "#075c9f"; context.font = "900 7px Arial"; context.textAlign = "center"; context.textBaseline = "middle"; context.fillText(item.abbreviation, itemX + 14, itemY + 8); }
    context.fillStyle = "#0a2740"; context.font = "700 7px Arial"; context.textAlign = "left"; context.fillText(fitCanvasText(context, item.name, Math.max(10, columnWidth - 51)), itemX + 33, itemY + 8);
    context.fillStyle = "#4d6980"; context.font = "900 7px Arial"; context.textAlign = "right"; context.fillText(String(item.count), legendX + (column + 1) * columnWidth - 6, itemY + 8);
  }
  if (!legendItems.length) { context.fillStyle = "#6f8292"; context.font = "700 8px Arial"; context.textAlign = "left"; context.fillText("Drag devices onto the print to build the legend.", legendX + 9, y + 34); }
  context.restore();
}

function drawContainedImage(context: CanvasRenderingContext2D, image: HTMLImageElement, x: number, y: number, width: number, height: number) {
  const ratio = Math.min(width / Math.max(1, image.naturalWidth), height / Math.max(1, image.naturalHeight));
  const renderedWidth = image.naturalWidth * ratio, renderedHeight = image.naturalHeight * ratio;
  context.drawImage(image, x + (width - renderedWidth) / 2, y + (height - renderedHeight) / 2, renderedWidth, renderedHeight);
}

function drawExportMarkerLabel(context: CanvasRenderingContext2D, value: string, x: number, y: number) {
  context.font = "700 8px Arial"; const label = fitCanvasText(context, value, 120), width = context.measureText(label).width + 8;
  context.fillStyle = "rgba(255,255,255,.94)"; context.fillRect(x - width / 2, y - 6.5, width, 13);
  context.fillStyle = "#10273b"; context.textAlign = "center"; context.textBaseline = "middle"; context.fillText(label, x, y);
}

function drawExportField(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, label: string, value: string) {
  context.strokeStyle = "#9aadb9"; context.lineWidth = 1; context.strokeRect(x, y, width, height);
  context.fillStyle = "#50708b"; context.font = "800 7px Arial"; context.textAlign = "left"; context.textBaseline = "alphabetic"; context.fillText(label, x + 8, y + 13);
  context.fillStyle = "#0a2740"; context.font = "800 10px Arial"; context.fillText(fitCanvasText(context, value, Math.max(10, width - 16)), x + 8, y + 31);
}

function fitCanvasText(context: CanvasRenderingContext2D, value: string, maxWidth: number) {
  if (context.measureText(value).width <= maxWidth) return value;
  let text = value;
  while (text.length > 1 && context.measureText(`${text}…`).width > maxWidth) text = text.slice(0, -1);
  return `${text}…`;
}

function parseSetup(value?: string): PrintSetup { try { const parsed = JSON.parse(value || "{}"); return { rotation: [0,90,180,270].includes(parsed.rotation) ? parsed.rotation : 0, crop: parsed.crop || null, pixelsPerFoot: typeof parsed.pixelsPerFoot === "number" ? parsed.pixelsPerFoot : null, complete: parsed.complete === true }; } catch { return { rotation: 0, crop: null, pixelsPerFoot: null, complete: false }; } }
function parseLayout(value?: string): LayoutData {
  try {
    const parsed = JSON.parse(value || "[]");
    const placementSource: unknown[] = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.placements) ? parsed.placements : []);
    const placements = placementSource.filter((item) => item && typeof item === "object").map((item) => {
      const placement = item as Placement;
      const catalog = catalogForPlacement(placement);
      const hasSecondFov = catalog?.subtype.fovCount === 2 || placement.fov2Enabled !== undefined;
      return {
        ...placement,
        manufacturer: typeof placement.manufacturer === "string" ? placement.manufacturer : "",
        model: typeof placement.model === "string" ? placement.model : "",
        customName: typeof placement.customName === "string" ? placement.customName : undefined,
        customAbbreviation: typeof placement.customAbbreviation === "string" ? placement.customAbbreviation : undefined,
        customPhoto: typeof placement.customPhoto === "string" ? placement.customPhoto : undefined,
        customHasFov: placement.customHasFov === true,
        doorPackageId: typeof placement.doorPackageId === "string" ? placement.doorPackageId : undefined,
        iconScale: Number.isFinite(placement.iconScale) ? clamp(placement.iconScale, MIN_ICON_SCALE, MAX_ICON_SCALE) : 100,
        installStatus: isDeviceInstallStatus(placement.installStatus) ? placement.installStatus : "NOT_STARTED",
        statusUpdatedAt: typeof placement.statusUpdatedAt === "number" && Number.isFinite(placement.statusUpdatedAt) ? placement.statusUpdatedAt : undefined,
        statusUpdatedBy: typeof placement.statusUpdatedBy === "string" ? placement.statusUpdatedBy : undefined,
        fovEnabled: typeof placement.fovEnabled === "boolean" ? placement.fovEnabled : (placement.customHasFov === true || !!catalog?.subtype.fov),
        fovAngle: Number.isFinite(placement.fovAngle) ? clamp(placement.fovAngle, 15, 360) : (catalog?.subtype.angle || 90),
        fovRange: Number.isFinite(placement.fovRange) ? clamp(placement.fovRange, 5, 250) : (catalog?.subtype.range || 30),
        fovRotation: Number.isFinite(placement.fovRotation) ? clamp(placement.fovRotation, 0, 359) : 0,
        fovColor: sanitizeFovColor(placement.fovColor, DEFAULT_FOV_COLOR),
        ...(hasSecondFov ? {
          fov2Enabled: typeof placement.fov2Enabled === "boolean" ? placement.fov2Enabled : true,
          fov2Angle: typeof placement.fov2Angle === "number" && Number.isFinite(placement.fov2Angle) ? clamp(placement.fov2Angle, 15, 360) : (catalog?.subtype.angle || 90),
          fov2Range: typeof placement.fov2Range === "number" && Number.isFinite(placement.fov2Range) ? clamp(placement.fov2Range, 5, 250) : (catalog?.subtype.range || 30),
          fov2Rotation: typeof placement.fov2Rotation === "number" && Number.isFinite(placement.fov2Rotation) ? clamp(placement.fov2Rotation, 0, 359) : 180,
          fov2Color: sanitizeFovColor(placement.fov2Color, DEFAULT_FOV_2_COLOR),
        } : {}),
      };
    });
    const doorPackages = (!Array.isArray(parsed) && Array.isArray(parsed?.doorPackages) ? parsed.doorPackages : []).flatMap((item: unknown) => {
      if (!item || typeof item !== "object") return [];
      const candidate = item as Partial<DoorPackage>;
      if (typeof candidate.id !== "string" || typeof candidate.x !== "number" || !Number.isFinite(candidate.x) || typeof candidate.y !== "number" || !Number.isFinite(candidate.y)) return [];
      return [{ locationName: typeof candidate.locationName === "string" ? candidate.locationName.slice(0, 120) : "", pageNumber: itemPage(candidate), id: candidate.id, name: typeof candidate.name === "string" && candidate.name.trim() ? candidate.name.slice(0, 80) : "Door Package", label: typeof candidate.label === "string" && candidate.label.trim() ? candidate.label.slice(0, 30) : "D", x: candidate.x, y: candidate.y, iconScale: typeof candidate.iconScale === "number" && Number.isFinite(candidate.iconScale) ? clamp(candidate.iconScale, MIN_ICON_SCALE, MAX_ICON_SCALE) : 100, displayMode: candidate.displayMode === "devices" ? "devices" : "package" }];
    });
    const doorPackageIds = new Set(doorPackages.map((item) => item.id));
    const groupedPlacements = placements.map((placement) => placement.doorPackageId && !doorPackageIds.has(placement.doorPackageId) ? { ...placement, doorPackageId: undefined } : placement);
    const fovWalls = (!Array.isArray(parsed) && Array.isArray(parsed?.fovWalls) ? parsed.fovWalls : []).filter((item: unknown) => {
      if (!item || typeof item !== "object") return false;
      const wall = item as Partial<FovWall>;
      return typeof wall.id === "string" && [wall.x1, wall.y1, wall.x2, wall.y2].every((value) => typeof value === "number" && Number.isFinite(value));
    }) as FovWall[];
    const lineRuns = (!Array.isArray(parsed) && Array.isArray(parsed?.lineRuns) ? parsed.lineRuns : []).flatMap((item: unknown, index: number) => {
      if (!item || typeof item !== "object") return [];
      const candidate = item as Partial<LineRun>;
      const points = Array.isArray(candidate.points) ? candidate.points.filter((point): point is LineRunPoint => !!point && typeof point === "object" && typeof point.x === "number" && Number.isFinite(point.x) && typeof point.y === "number" && Number.isFinite(point.y)).slice(0, 250) : [];
      if (typeof candidate.id !== "string" || points.length < 2) return [];
      return [{ pageNumber: itemPage(candidate), id: candidate.id, name: typeof candidate.name === "string" ? candidate.name.slice(0, 80) : `Run ${index + 1}`, points, overagePercent: typeof candidate.overagePercent === "number" && Number.isFinite(candidate.overagePercent) ? clamp(candidate.overagePercent, 0, 100) : DEFAULT_LINE_RUN_OVERAGE, color: sanitizeLineRunColor(candidate.color) }];
    });
    return { placements: groupedPlacements, doorPackages, fovWalls, lineRuns, showFovWalls: Array.isArray(parsed) || parsed?.showFovWalls !== false, showDeviceLabels: Array.isArray(parsed) || parsed?.showDeviceLabels !== false };
  } catch { return { placements: [], doorPackages: [], fovWalls: [], lineRuns: [], showFovWalls: true, showDeviceLabels: true }; }
}
function fovSectorPath(x: number, y: number, radius: number, angleValue: number, rotation: number) {
  const angle = clamp(angleValue, 15, 360);
  if (angle >= 359) return `M ${x + radius} ${y} A ${radius} ${radius} 0 1 0 ${x - radius} ${y} A ${radius} ${radius} 0 1 0 ${x + radius} ${y} Z`;
  const start = (rotation - angle / 2) * Math.PI / 180;
  const end = (rotation + angle / 2) * Math.PI / 180;
  const x1 = x + Math.cos(start) * radius, y1 = y + Math.sin(start) * radius;
  const x2 = x + Math.cos(end) * radius, y2 = y + Math.sin(end) * radius;
  return `M ${x} ${y} L ${x1} ${y1} A ${radius} ${radius} 0 ${angle > 180 ? 1 : 0} 1 ${x2} ${y2} Z`;
}
function wallShadowPoints(camera: Placement, wall: FovWall, crop: { x: number; y: number; w: number; h: number }) {
  const far = Math.hypot(crop.w, crop.h) * 4;
  const extend = (x: number, y: number) => {
    const dx = x - camera.x, dy = y - camera.y, length = Math.max(1, Math.hypot(dx, dy));
    return { x: x + dx / length * far, y: y + dy / length * far };
  };
  const a = extend(wall.x1, wall.y1), b = extend(wall.x2, wall.y2);
  return `${wall.x1 - crop.x},${wall.y1 - crop.y} ${wall.x2 - crop.x},${wall.y2 - crop.y} ${b.x - crop.x},${b.y - crop.y} ${a.x - crop.x},${a.y - crop.y}`;
}
function editableRole(role: ProjectPayload["role"]) { return role === "OWNER" || role === "ADMIN" || role === "DESIGNER"; }
function clamp(value: number, min: number, max: number) { return Math.max(min, Math.min(max, value)); }

function buildLegendItems(placements: Placement[]) {
    const items = new Map<string, { abbreviation: string; name: string; count: number; photo: string }>();
    for (const placement of placements) {
      const catalog = catalogForPlacement(placement);
      if (!catalog) continue;
      const legendKey = placement.typeId === "custom" ? `${placement.subtypeId}:${placement.customAbbreviation || "CST"}:${placement.customName || "Custom Device"}` : `${placement.subtypeId}:${placement.manufacturer}:${placement.model}`;
      const current = items.get(legendKey);
      if (current) current.count += deviceQuantity(placement);
      else items.set(legendKey, { abbreviation: catalog.type.abbreviation, name: placement.model ? `${placement.manufacturer} ${placement.model}` : catalog.subtype.name, count: deviceQuantity(placement), photo: photoForPlacement(placement) });
    }
    return [...items.values()];
}
