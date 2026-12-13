'use client';

import { CurseforgeNotice } from '@/components/browse/curseforge-notice';
import { ModpackCard } from '@/components/browse/modpack-card';
import { SoftwareCard } from '@/components/browse/software-card';
import { Input } from '@/components/ui/input';
import { getMods, searchModpacks } from '@/lib/curseforge';
import { Modpack } from '@/types/modpack';
import { getGameIcon } from '@/components/games/game-icons';
import type { GameInfo } from '@/lib/game-form';
import { useEffect, useState } from 'react';

const SEARCH_DEBOUNCE_MS = 400;

interface BrowseViewProps {
  games: GameInfo[];
  gamesError: string | null;
}

export function BrowseView({ games, gamesError }: BrowseViewProps) {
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
    <main className="flex-1 container mx-auto px-4 py-4 md:py-8">
      <div className="flex flex-col gap-8 md:gap-10">
        <section className="flex flex-col gap-4 md:gap-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Deploy a server</h1>
            <p className="text-muted-foreground">Pick a game to set up a new server.</p>
          </div>

          {gamesError && (
            <div role="alert" className="bg-destructive/15 text-destructive p-4 rounded-md">
              Could not load games: {gamesError}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-6 lg:grid-cols-4 xl:grid-cols-5">
            {games.map((game) => (
              <SoftwareCard
                key={game.id}
                title={game.name}
                description={game.description}
                icon={getGameIcon(game.id)}
                category={game.category}
                href={`/deploy/${game.id}`}
              />
            ))}
            {!gamesError && games.length === 0 && (
              <div className="col-span-full text-center py-12 text-muted-foreground">
                No games available.
              </div>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-4 md:gap-6">
          <div className="flex flex-col items-stretch justify-between gap-3 md:flex-row md:items-center md:gap-4">
            <div>
              <h2 className="text-xl font-bold tracking-tight md:text-2xl">Minecraft modpacks</h2>
              <p className="text-muted-foreground">
                Find a CurseForge modpack and deploy it as a Minecraft Java server.
              </p>
            </div>
            <Input
              value={query}
              placeholder="Search modpacks..."
              aria-label="Search modpacks"
              className="h-10 md:h-9 md:max-w-xs"
              onChange={(e) => {
                setQuery(e.target.value);
              }}
            />
          </div>

          {error && <CurseforgeNotice message={error} />}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 md:grid-cols-3 md:gap-6 lg:grid-cols-4 xl:grid-cols-5">
            {modpacks &&
              modpacks.map((modpack) => <ModpackCard key={modpack.name} modpack={modpack} />)}
            {modpacks && modpacks.length === 0 && (
              <div className="col-span-full text-center py-12 text-muted-foreground">
                No modpacks found.
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
