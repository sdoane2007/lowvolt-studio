"use client";
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cameraGeometry, cameraRecord } from '@/app/lib/camera-preview';
import { cameraRecords, cameraStatusLabels } from '@/app/lib/camera-presets';
import styles from './camera-preview.module.css';

type Props = { manufacturer: string; model: string; label: string; angle: number; distance: number; head?: number; panoramic?: boolean; onApply?: (angle: number, distance: number) => void };
export function CameraPreview(props: Props) {
  return <CameraPreviewModel key={`${props.manufacturer}|${props.model}|${props.head || 0}`} {...props} />;
}
function CameraPreviewModel(props: Props) {
  const record = cameraRecord(props.manufacturer, props.model);
  const [variant, setVariant] = useState(0);
  const profile = record?.presets[variant];
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(!profile);
  const [width, setWidth] = useState(profile?.width || 0);
  const [height, setHeight] = useState(profile?.height || 0);
  const [angle, setAngle] = useState(profile ? Math.max(profile.minAngle, Math.min(profile.maxAngle, props.angle)) : props.angle < 180 ? props.angle : 90);
  const [distance, setDistance] = useState(props.distance);
  const [targetWidth, setTargetWidth] = useState(4.5);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState('');
  const [aiPhoto, setAiPhoto] = useState<HTMLImageElement | null>(null);
  const [aiError, setAiError] = useState(false);
  const sourcePhoto = photo || aiPhoto;
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLCanvasElement>(null);
  const detail = useRef<HTMLCanvasElement>(null);
  const uploadSequence = useRef(0);
  const geometry = cameraGeometry(distance, angle, width, height, targetWidth);
  const valid = !!geometry && Number.isInteger(width) && Number.isInteger(height) && width <= 8192 && height <= 8192 && distance >= 1 && distance <= 1000 && targetWidth >= .1 && targetWidth <= 100 && angle >= 1 && angle <= 179;
  useEffect(() => { if (open) dialog.current?.showModal(); }, [open]);
  useEffect(() => {
    if (!open || aiPhoto) return;
    let cancelled = false;
    const image = new window.Image();
    image.src = '/camera-preview/ai-person.png';
    image.decode().then(() => { if (!cancelled) { setAiPhoto(image); setAiError(false); } }).catch(() => { if (!cancelled) setAiError(true); });
    return () => { cancelled = true; };
  }, [open, aiPhoto]);

  useEffect(() => {
    if (!open || !valid || !geometry || !sourcePhoto || !frame.current || !detail.current) return;
    const target = document.createElement('canvas');
    const scale = Math.min(1, 1600 / sourcePhoto.naturalWidth, 2400 / sourcePhoto.naturalHeight);
    target.width = Math.max(1, Math.round(sourcePhoto.naturalWidth * scale));
    target.height = Math.max(1, Math.round(sourcePhoto.naturalHeight * scale));
    target.getContext('2d')!.drawImage(sourcePhoto, 0, 0, target.width, target.height);
    const pixels = Math.max(1, Math.min(target.width, Math.round(geometry.targetPixels)));
    const sampled = document.createElement('canvas'); sampled.width = pixels; sampled.height = Math.max(1, Math.min(8192, Math.round(pixels * target.height / target.width)));
    sampled.getContext('2d')!.drawImage(target, 0, 0, sampled.width, sampled.height);
    const f = frame.current; f.width = Math.max(1, Math.round(Math.min(960, 1200 * width / height))); f.height = Math.max(1, Math.round(f.width * height / width));
    const c = f.getContext('2d')!; c.fillStyle = '#182b3b'; c.fillRect(0, 0, f.width, f.height);
    const displayWidth = geometry.targetPixels / width * f.width;
    const displayHeight = displayWidth * target.height / target.width;
    c.imageSmoothingEnabled = false; c.drawImage(sampled, (f.width - displayWidth) / 2, (f.height - displayHeight) / 2, displayWidth, displayHeight);
    const d = detail.current; d.width = Math.max(1, Math.round(Math.min(800, 1000 * target.width / target.height))); d.height = Math.max(1, Math.round(d.width * target.height / target.width));
    const dc = d.getContext('2d')!; dc.imageSmoothingEnabled = false; dc.drawImage(sampled, 0, 0, d.width, d.height);
  }, [open, valid, width, height, angle, distance, targetWidth, sourcePhoto]); // Geometry is derived from these inputs.
  async function upload(file?: File) {
    const sequence = ++uploadSequence.current;
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024) { setError('Choose a JPG, PNG, or WebP under 20 MB.'); return; }
    const url = URL.createObjectURL(file);
    try { const img = new window.Image(); img.src = url; await img.decode(); if (sequence === uploadSequence.current) { setPhoto(img); setError(''); } }
    catch { if (sequence === uploadSequence.current) setError('That image could not be opened. Try another photo.'); }
    finally { URL.revokeObjectURL(url); }
  }
  const number = (label: string, value: number, change: (v: number) => void, min: number, max: number, step = 1) => <label>{label}<input type="number" value={value || ''} min={min} max={max} step={step} onChange={e => change(Number(e.target.value))} /></label>;
  return <><button type="button" className={styles.launch} onClick={() => setOpen(true)}>Camera distance preview</button>{open && createPortal(<dialog ref={dialog} className={styles.dialog} onClose={() => setOpen(false)} onClick={e => e.stopPropagation()} onPointerDown={e => e.stopPropagation()} aria-labelledby="camera-preview-title">
    <header><div><h2 id="camera-preview-title">Camera distance preview</h2><p>{props.label}{props.head ? ` · Head ${props.head}` : ''} · {props.manufacturer} {props.model || 'Custom camera'}</p></div><button type="button" aria-label="Close camera preview" onClick={() => dialog.current?.close()}>×</button></header>
    <div className={styles.body}>
      <p>Estimate how much detail a camera captures at a chosen distance. Use the AI-generated person or upload a cropped photo of a person, plate, or object.</p>
      {record?.note && <p className={styles.notice}>{record.note}</p>}
      {record && record.presets.length > 1 && <label className={styles.variant}>Lens / recording view<select value={variant} onChange={e => { const index = Number(e.target.value); const next = record.presets[index]; setVariant(index); setCustom(false); setWidth(next.width); setHeight(next.height); setAngle(Math.max(next.minAngle, Math.min(next.maxAngle, angle))); }}>{record.presets.map((preset, index) => <option key={index} value={index}>{preset.view || `Variant ${index + 1}`}</option>)}</select></label>}
      {profile ? <p>Verified preset: {profile.width} × {profile.height} · {profile.minAngle}–{profile.maxAngle}° horizontal FOV. {profile.view && `${profile.view}. `}{profile.note} <a href={profile.source} target="_blank" rel="noreferrer">Manufacturer specifications</a></p> : <p className={styles.notice}>{record ? cameraStatusLabels[record.status] : 'No verified preset for this model'}. Enter its recording resolution and horizontal FOV from the manufacturer’s datasheet. {record?.source && <a href={record.source} target="_blank" rel="noreferrer">Manufacturer camera catalog</a>}</p>}
      <details><summary>Camera catalog coverage · {Object.values(cameraRecords).filter(r => r.status === 'verified').length} verified models / {Object.keys(cameraRecords).length} entries</summary><p>Presets use the specified lens and recording view. Other entries require manual settings. Specifications checked September 8, 2026.</p><div className={styles.table}><table><thead><tr><th>Manufacturer / model</th><th>Preview support</th></tr></thead><tbody>{Object.entries(cameraRecords).sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => <tr key={key}><td>{key.replace('|', ' · ')}</td><td>{cameraStatusLabels[value.status]}{value.presets.length > 1 ? ` · ${value.presets.length} variants` : ''}</td></tr>)}</tbody></table></div></details>
      {props.panoramic && <p className={styles.notice}>For fisheye, panoramic, thermal, and multi-sensor cameras, use a single rectilinear visible-light view with its own resolution and FOV. This preview does not simulate stitching, dewarping, or thermal imaging.</p>}
      {profile && <label className={styles.check}><input type="checkbox" checked={custom} onChange={e => { setCustom(e.target.checked); if (!e.target.checked) { setWidth(profile.width); setHeight(profile.height); setAngle(Math.max(profile.minAngle, Math.min(profile.maxAngle, angle))); } }} />Custom lens / recording settings</label>}
      <div className={styles.controls}>
        {number('Distance along viewing direction (ft)', distance, setDistance, 1, 1000, .5)}
        {number('Horizontal field of view (°)', angle, v => setAngle(custom ? v : Math.max(profile!.minAngle, Math.min(profile!.maxAngle, v))), custom ? 1 : profile!.minAngle, custom ? 179 : profile!.maxAngle, .1)}
        {custom ? <>{number('Recording width (pixels)', width, setWidth, 1, 8192)}{number('Recording height (pixels)', height, setHeight, 1, 8192)}</> : <p>Recording resolution<br /><b>{width} × {height}</b></p>}
        {number('Full target / cropped photo width (ft)', targetWidth, setTargetWidth, .1, 100, .1)}
      </div>
      <div className={styles.presets}>{[10,25,50,75,100,150].map(ft => <button key={ft} type="button" aria-pressed={distance === ft} onClick={() => setDistance(ft)}>{ft} ft</button>)}</div>
      <div className={styles.upload}><label>Use your own target photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => void upload(e.target.files?.[0])} /></label>{photo && <button type="button" onClick={() => { uploadSequence.current++; setPhoto(null); setTargetWidth(4.5); setError(''); }}>Use AI person</button>}</div>
      <p className={styles.hint}>The default AI sample represents an approximately 6 ft tall person at a full-image width of 4.5 ft, including background. Crop your photo to the subject first, then enter the real width represented by the entire cropped image. Photo stays in this preview and is not saved to the print.</p>
      {error && <p role="alert">{error}</p>}
      {!sourcePhoto && <p role="status" className={styles.notice}>{aiError ? "The AI sample could not load. Close and reopen the preview to retry, or upload a photo." : "Loading AI reference image…"}</p>}
      {valid && geometry && sourcePhoto ? <>
        <div className={styles.metrics}><p>Scene width<b>{geometry.sceneWidth.toFixed(1)} ft</b></p><p>Scene height<b>{geometry.sceneHeight.toFixed(1)} ft</b></p><p>Pixel density<b>{geometry.pixelsPerFoot.toFixed(1)} px/ft</b></p><p>Target width<b>{geometry.targetPixels.toFixed(0)} pixels</b></p></div>
        <div className={styles.images}><figure><figcaption>Camera frame · {photo ? 'uploaded target' : 'AI person'}</figcaption><canvas ref={frame} aria-label="Estimated camera frame at selected distance" /></figure><figure><figcaption>Enlarged {photo ? 'target' : 'AI person'} · estimated detail</figcaption><canvas ref={detail} aria-label="Enlarged target showing pixel detail" /></figure></div>
        {(geometry.targetPixels > width || geometry.targetPixels * (sourcePhoto.naturalHeight / sourcePhoto.naturalWidth) > height) && <p className={styles.notice}>The target extends beyond the camera frame. The enlarged view shows the full reference target; only the portion inside the camera frame would be captured.</p>}
        <div className={styles.table}><table><caption>Distance comparison at {angle}°</caption><thead><tr><th>Distance</th><th>Scene width</th><th>Pixels / ft</th><th>Target pixels</th></tr></thead><tbody>{[10,25,50,75,100,150].map(ft => { const g = cameraGeometry(ft, angle, width, height, targetWidth)!; return <tr key={ft}><td>{ft} ft</td><td>{g.sceneWidth.toFixed(1)} ft</td><td>{g.pixelsPerFoot.toFixed(1)}</td><td>{g.targetPixels.toFixed(0)}</td></tr>; })}</tbody></table></div>
        {props.onApply && !props.panoramic && angle >= 15 && distance >= 5 && distance <= 250 && <button className={styles.apply} type="button" onClick={() => { props.onApply?.(angle, distance); dialog.current?.close(); }}>Apply FOV and range to print{props.head ? ` · Head ${props.head}` : ''}</button>}
      </> : !valid ? <p role="status" className={styles.notice}>Enter a valid resolution, distance (1–1,000 ft), target width (0.1–100 ft), and FOV between 1° and 179° to show the preview.</p> : null}
      <p className={styles.hint}>Planning estimate for a flat target perpendicular to the viewing direction. Distance is axial depth, not ground distance. Lighting, focus, mounting angle, compression, motion, lens distortion, and source-photo quality affect actual results. This is not live footage or a guarantee of identification.</p>
    </div>
  </dialog>, document.body)}</>;
}
