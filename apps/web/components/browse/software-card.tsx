import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import React from 'react';

interface SoftwareCardProps {
  title: string;
  description: string;
  icon: React.ElementType;
  category?: string;
  href: string;
}

/** Spiel-Kachel; die ganze Kachel führt zum Deploy-Formular. */
export function SoftwareCard({
  title,
  description,
  icon: Icon,
  category,
  href,
}: SoftwareCardProps) {
  return (
    <Link
      href={href}
      className="group/tile block h-full rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <Card
        size="sm"
        className="h-full gap-3 border-primary/20 transition-shadow group-hover/tile:shadow-lg"
      >
        <div className="flex items-start justify-between gap-2 px-4">
          <div className="rounded-lg bg-primary/10 p-2">
            <Icon className="size-7 text-primary" />
          </div>
          {category && (
            <Badge variant="secondary" className="max-w-[60%] truncate">
              {category}
            </Badge>
          )}
        </div>
        <div className="flex flex-1 flex-col gap-1 px-4">
          <h3 className="font-bold leading-tight md:text-lg">{title}</h3>
          <p className="line-clamp-2 text-sm text-foreground/80 md:line-clamp-3">{description}</p>
        </div>
        <span className={cn(buttonVariants({ size: 'lg' }), 'mx-4 hidden md:flex')}>Deploy</span>
      </Card>
    </Link>
  );
}
