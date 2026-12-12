import { BrowseView } from '@/components/browse/browse-view';
import Navbar from '@/components/navigation/navbar';
import { listGames } from '@/lib/api';

export const dynamic = 'force-dynamic';

export default async function Page() {
  const { data: games, error } = await listGames();

  return (
    <div className="flex flex-col min-h-screen">
      <Navbar />
      <BrowseView games={games ?? []} gamesError={error} />
    </div>
  );
}
