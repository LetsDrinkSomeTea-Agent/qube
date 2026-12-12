'use client';

import { CurseforgeNotice } from '@/components/browse/curseforge-notice';
import { ModpackCard } from '@/components/browse/modpack-card';
import { SoftwareCard } from '@/components/browse/software-card';
import { Input } from '@/components/ui/input';
import { getMods, searchModpacks } from '@/lib/curseforge';
import { Modpack } from '@/types/modpack';
import { IconCube, IconDeviceGamepad } from '@tabler/icons-react';
import { useEffect, useState } from 'react';

const SEARCH_DEBOUNCE_MS = 400;

export function BrowseView() {
  const [modpacks, setModpacks] = useState<Modpack[]>();
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState<string>('');

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      const trimmed = query.trim();
      const result = trimmed === '' ? await getMods() : await searchModpacks(trimmed);
      if (cancelled) return;
      setModpacks(result.data ?? undefined);
      setError(result.error);
    };

    const delayDebounceFn = setTimeout(load, SEARCH_DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(delayDebounceFn);
    };
  }, [query]);

  return (
    <main className="flex-1 container mx-auto px-4 py-8">
      <div className="flex flex-col space-y-6">
        <div className="flex flex-col space-y-2">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Browse Modpacks</h1>
              <p className="text-muted-foreground">
                Entdecke und installiere deine Lieblings-Modpacks mit einem Klick.
              </p>
            </div>
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
          <SoftwareCard
            title="Vanilla Java"
            description="Der Standard Minecraft Java Edition Server."
            icon={IconCube}
            href="/deploy/vanilla"
          />
          <SoftwareCard
            title="Bedrock Edition"
            description="Offizieller Server für Minecraft Bedrock Edition."
            icon={IconDeviceGamepad}
            href="/deploy/bedrock"
          />
        </div>

        {error && <CurseforgeNotice message={error} />}

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
          {modpacks &&
            modpacks.map((modpack) => <ModpackCard key={modpack.name} modpack={modpack} />)}
          {modpacks && modpacks.length === 0 && (
            <div className="col-span-full text-center py-12 text-muted-foreground">
              Keine Modpacks gefunden.
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
