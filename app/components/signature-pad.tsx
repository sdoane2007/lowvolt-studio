"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

/** Finger or mouse signature on a white canvas, saved as a PNG. */
export function SignaturePad({ defaultName, onSign, prompt = "Hand the device to the customer to sign with a finger.", submitLabel = "Sign", ready = true, children }: {
  defaultName: string; onSign: (name: string, image: string) => Promise<void>; prompt?: string; submitLabel?: string;
  /** Extra conditions the page needs before signing (for example, a box to accept the terms). */
  ready?: boolean; children?: ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [inked, setInked] = useState(false);
  const [name, setName] = useState(defaultName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const reset = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth || 600;
    canvas.width = Math.round(width * ratio); canvas.height = Math.round(180 * ratio);
    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.fillStyle = "#fff"; context.fillRect(0, 0, width, 180);
    context.strokeStyle = "#0b1f33"; context.lineWidth = 2.4; context.lineCap = "round"; context.lineJoin = "round";
    setInked(false);
  }, []);
  useEffect(() => { const task = window.setTimeout(reset, 0); return () => window.clearTimeout(task); }, [reset]);

  const point = (event: ReactPointerEvent<HTMLCanvasElement>) => { const box = event.currentTarget.getBoundingClientRect(); return { x: event.clientX - box.left, y: event.clientY - box.top }; };
  return <div className="signature-pad no-print-controls">
    {prompt && <p className="report-note">{prompt}</p>}
    <canvas ref={canvasRef} className="signature-canvas" aria-label="Signature area"
      onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drawing.current = true; last.current = point(event); }}
      onPointerMove={(event) => {
        if (!drawing.current || !last.current) return;
        const context = event.currentTarget.getContext("2d"); const next = point(event);
        if (!context) return;
        context.beginPath(); context.moveTo(last.current.x, last.current.y); context.lineTo(next.x, next.y); context.stroke();
        last.current = next; if (!inked) setInked(true);
      }}
      onPointerUp={() => { drawing.current = false; last.current = null; }} onPointerCancel={() => { drawing.current = false; last.current = null; }} />
    {children}
    <div className="signature-row">
      <input value={name} maxLength={120} placeholder="Printed name" aria-label="Printed name" onChange={(event) => setName(event.target.value)} />
      <button type="button" className="action-button secondary" disabled={busy} onClick={reset}>Clear</button>
      <button type="button" className="action-button" disabled={busy || !inked || !name.trim() || !ready} onClick={async () => {
        const canvas = canvasRef.current; if (!canvas) return;
        setBusy(true); setError("");
        try { await onSign(name.trim(), canvas.toDataURL("image/png")); }
        catch (cause) { setError(cause instanceof Error ? cause.message : "The signature could not be saved."); setBusy(false); }
      }}>{busy ? "Saving…" : submitLabel}</button>
    </div>
    {error && <div className="error-banner" role="alert">{error}</div>}
  </div>;
}
