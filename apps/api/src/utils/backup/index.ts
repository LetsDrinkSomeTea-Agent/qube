function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'server';
}

function formatTimestamp(date: Date): string {
  const iso = date.toISOString(); // 2026-12-12T17:54:07.090Z (UTC)
  return `${iso.slice(0, 10).replaceAll('-', '')}-${iso.slice(11, 16).replace(':', '')}`;
}

export function buildBackupFileName(serverName: string, date: Date = new Date()): string {
  return `${slugify(serverName)}-${formatTimestamp(date)}.tar`;
}
