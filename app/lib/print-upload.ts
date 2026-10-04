export const PRINT_CHUNK_SIZE = 768 * 1024;
export const MAX_PRINT_SIZE = 50 * 1024 * 1024;

export function printUploadPrefix(projectId: string, uploadId: string) {
  return `projects/${projectId}/prints/${uploadId}/chunks/`;
}

export function printChunkKey(projectId: string, uploadId: string, partNumber: number) {
  return `${printUploadPrefix(projectId, uploadId)}${String(partNumber).padStart(5, "0")}`;
}
