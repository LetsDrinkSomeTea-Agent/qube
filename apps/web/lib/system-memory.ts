// Arbeitsspeicher des Hosts: reiner Kern ohne React und I/O.

import type { SystemInfo } from '@/types/monitoring';

const LOW_MEMORY_FLOOR_MB = 1024;
const LOW_MEMORY_SHARE = 0.1;

/** Knapp: weniger als 1 GB oder 10 % des Hostspeichers verfügbar (der größere Wert zählt). */
export function isMemoryLow({
  memoryAvailableMb,
  memoryTotalMb,
}: Pick<SystemInfo, 'memoryAvailableMb' | 'memoryTotalMb'>): boolean {
  if (memoryAvailableMb === null) return false;
  return memoryAvailableMb < Math.max(LOW_MEMORY_FLOOR_MB, memoryTotalMb * LOW_MEMORY_SHARE);
}

/** Anteil in Prozent (0–100) für Balken; 0 bei unbekanntem oder leerem Maß. */
export function percentOf(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.min(100, Math.max(0, (part / whole) * 100));
}
