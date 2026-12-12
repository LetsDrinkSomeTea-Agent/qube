import { BrowseView } from '@/components/browse/browse-view';
import Navbar from '@/components/navigation/navbar';

export default function Page() {
  return (
    <div className="flex flex-col min-h-screen">
      <Navbar />
      <BrowseView />
    </div>
  );
}
