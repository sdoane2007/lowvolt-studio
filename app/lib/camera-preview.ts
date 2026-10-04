import { cameraRecords, cameraKey } from './camera-presets';
export type { CameraPreset as CameraProfile } from './camera-presets';
export function cameraRecord(manufacturer: string, model: string) { return cameraRecords[cameraKey(manufacturer, model)]; }
export function cameraProfile(manufacturer: string, model: string) { return cameraRecord(manufacturer, model)?.presets[0]; }
export function cameraGeometry(distance: number, angle: number, width: number, height: number, targetWidth: number) {
  if (![distance, angle, width, height, targetWidth].every(Number.isFinite) || distance <= 0 || angle <= 0 || angle >= 180 || width <= 0 || height <= 0 || targetWidth <= 0) return null;
  const sceneWidth = 2 * distance * Math.tan(angle * Math.PI / 360);
  return { sceneWidth, sceneHeight: sceneWidth * height / width, pixelsPerFoot: width / sceneWidth, targetPixels: targetWidth * width / sceneWidth };
}
