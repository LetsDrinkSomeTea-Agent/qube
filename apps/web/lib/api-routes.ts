// Pfade der Route Handler, die der Browser direkt anspricht. Ein <a> oder EventSource bekommt den
// basePath nicht automatisch (anders als <Link>), deshalb wird er hier explizit vorangestellt.

export const jobEventsPath = (basePath: string, jobId: string) =>
  `${basePath}/servers/jobs/${encodeURIComponent(jobId)}/events`;

export const logStreamPath = (basePath: string, containerId: string, tail: number) =>
  `${basePath}/container/${encodeURIComponent(containerId)}/logs/stream?tail=${tail}`;

export const backupPath = (basePath: string, containerId: string) =>
  `${basePath}/container/${encodeURIComponent(containerId)}/backup`;

export const backupDownloadPath = (basePath: string, containerId: string, backupId: string) =>
  `${basePath}/container/${encodeURIComponent(containerId)}/backups/${encodeURIComponent(backupId)}`;

/** Ziel des Datei-Uploads zum Wiederherstellen (POST, multipart mit dem Feld `file`). */
export const restoreUploadPath = (basePath: string, containerId: string) =>
  `${basePath}/container/${encodeURIComponent(containerId)}/restore`;
