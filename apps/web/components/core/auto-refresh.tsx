'use client';

import { usePolling } from '@/lib/use-polling';
import { useRouter } from 'next/navigation';

/** Lädt die Server Components der Seite im Intervall neu (nur bei sichtbarem Tab). */
export function AutoRefresh({ intervalMs }: { intervalMs: number }) {
  const router = useRouter();
  usePolling(() => router.refresh(), { intervalMs, immediate: false });
  return null;
}
