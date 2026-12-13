import { DeployForm } from '@/components/deploy/deploy-form';
import Navbar from '@/components/navigation/navbar';
import { CurseforgeNotice } from '@/components/browse/curseforge-notice';
import { GameIcon } from '@/components/games/game-icons';
import { getSystemInfo, listGames } from '@/lib/api';
import { getBasePath } from '@/lib/config';
import { getModpackBySlug } from '@/lib/curseforge';
import type { Modpack } from '@/types/modpack';
import Image from 'next/image';
import { notFound } from 'next/navigation';

/** Nur dieses Spiel kann ein CurseForge-Modpack vorbelegen (?modpack=<slug>). */
const MODPACK_GAME = 'minecraft-java';

interface PageProps {
  params: Promise<{ game: string }>;
  searchParams: Promise<{ modpack?: string | string[] }>;
}

export default async function Page({ params, searchParams }: PageProps) {
  const { game: gameId } = await params;
  const { modpack: modpackParam } = await searchParams;
  const modpackSlug = Array.isArray(modpackParam) ? modpackParam[0] : modpackParam;

  const [{ data: games, error: gamesError }, { data: system }] = await Promise.all([
    listGames(),
    getSystemInfo(),
  ]);
  const game = games?.find((candidate) => candidate.id === gameId);
  if (games && !game) notFound();

  let modpack: Modpack | null = null;
  let modpackError: string | null = null;
  if (game && game.id === MODPACK_GAME && modpackSlug) {
    ({ data: modpack, error: modpackError } = await getModpackBySlug(modpackSlug));
  }

  const error = gamesError ?? modpackError;

  return (
    <div className="flex flex-col min-h-screen">
      <Navbar />
      <main className="flex-1 container mx-auto px-4 py-4 md:py-8">
        <div className="flex flex-col gap-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight mb-2">Deploy New Server</h1>
            <p className="text-muted-foreground">Configure your server settings below.</p>
          </div>

          {error && <CurseforgeNotice message={error} />}

          {game && !error && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Left Column: Info */}
              <div className="space-y-6">
                <div className="p-6 border rounded-xl bg-muted/10 flex flex-col items-center text-center space-y-4">
                  {modpack ? (
                    <>
                      <div className="relative w-32 h-32 rounded-xl overflow-hidden shadow-md">
                        <Image
                          src={modpack.logo?.thumbnailUrl || ''}
                          alt={modpack.name}
                          fill
                          className="object-cover"
                        />
                      </div>
                      <div>
                        <h2 className="text-xl font-bold">{modpack.name}</h2>
                        <p className="text-sm text-muted-foreground">{modpack.authors[0]?.name}</p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="w-32 h-32 rounded-xl bg-primary/10 flex items-center justify-center">
                        <GameIcon gameId={game.id} className="w-16 h-16 text-primary" />
                      </div>
                      <div>
                        <h2 className="text-xl font-bold">{game.name}</h2>
                        <p className="text-sm text-muted-foreground">{game.description}</p>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Right Column: Form */}
              <div className="lg:col-span-2">
                <DeployForm
                  key={game.id}
                  game={game}
                  basePath={getBasePath()}
                  availableMemoryMb={system?.memoryAvailableMb}
                  defaultName={modpack?.name}
                  presetOptions={modpack ? { type: 'AUTO_CURSEFORGE', cfSlug: modpack.slug } : {}}
                />
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
