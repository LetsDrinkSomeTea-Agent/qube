import { Modpack } from '@/types/modpack.d';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { IconDownload, IconThumbUp } from '@tabler/icons-react';
import Image from 'next/image';
import Link from 'next/link';

interface ModpackCardProps {
  modpack: Modpack;
}

/** Kompakt: auf dem Handy quadratisches Vorschaubild oben links neben dem Text, ab sm breites Bild oben; ohne Bild entfällt der Platz. */
export function ModpackCard({ modpack }: ModpackCardProps) {
  const thumbnailUrl = modpack.logo?.thumbnailUrl;

  return (
    <Card
      size="sm"
      className="h-full flex-row gap-0 overflow-hidden py-0 transition-shadow hover:shadow-lg sm:flex-col"
    >
      {thumbnailUrl && (
        <div className="relative m-4 mr-0 size-20 shrink-0 self-start overflow-hidden rounded-md bg-muted sm:m-0 sm:aspect-[3/2] sm:h-auto sm:w-full sm:rounded-none">
          <Image
            src={thumbnailUrl}
            alt={modpack.name}
            fill
            sizes="(min-width: 640px) 20vw, 80px"
            className="object-cover transition-transform hover:scale-105"
          />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2 p-4">
        <div>
          <h3 className="line-clamp-1 font-bold sm:text-lg">{modpack.name}</h3>
          <p className="line-clamp-1 text-sm text-muted-foreground">
            by {modpack.authors.map((a) => a.name).join(', ')}
          </p>
        </div>
        <p className="line-clamp-2 text-sm text-muted-foreground sm:line-clamp-3">
          {modpack.summary}
        </p>
        <div className="flex flex-wrap gap-2">
          {modpack.categories.slice(0, 3).map((category) => (
            <Badge key={category.id} variant="secondary" className="text-xs">
              {category.name}
            </Badge>
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <div className="flex items-center gap-1">
              <IconDownload className="size-4" />
              <span>{(modpack.downloadCount / 1000).toFixed(1)}k</span>
            </div>
            <div className="flex items-center gap-1">
              <IconThumbUp className="size-4" />
              <span>{modpack.thumbsUpCount}</span>
            </div>
          </div>
          <Button size="lg" asChild>
            <Link href={`/browse/${modpack.id}`}>Details</Link>
          </Button>
        </div>
      </div>
    </Card>
  );
}
