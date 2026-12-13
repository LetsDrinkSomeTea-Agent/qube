'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

type ApiAction = Promise<{ error: string | null }>;

interface RunOptions {
  /** Toast bei Erfolg. */
  success?: string;
  /** Seite danach neu laden (Standard); false, wenn der Aufrufer ohnehin wegnavigiert. */
  refresh?: boolean;
}

/** Führt eine Server-Aktion aus, meldet Fehler als Toast und lädt danach die Seite neu. */
export function useContainerAction() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function run(action: () => ApiAction, options: RunOptions = {}): Promise<boolean> {
    const { success, refresh = true } = options;
    setPending(true);
    const { error } = await action();
    setPending(false);
    if (error) toast.error(error);
    else if (success) toast.success(success);
    if (refresh) router.refresh();
    return !error;
  }

  return { pending, run };
}
