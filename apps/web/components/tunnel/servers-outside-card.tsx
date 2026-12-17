import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { describeOutsideReason } from '@/lib/tunnel';
import type { ServerOutside } from '@/types/tunnel';
import Link from 'next/link';

export function ServersOutsideCard({ servers }: { servers: ServerOutside[] }) {
  if (servers.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>These servers are not reachable through the tunnel</CardTitle>
        <CardDescription>Players can still join them through a port forward.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="flex flex-col gap-3 text-sm">
          {servers.map(({ id, name, reasons }) => (
            <li key={id} className="flex flex-col gap-1">
              <Link href={`/container/${id}`} className="font-medium text-blue-500 hover:underline">
                {name}
              </Link>
              {reasons.map((reason) => (
                <p key={reason} className="text-muted-foreground">
                  {describeOutsideReason(reason)}
                </p>
              ))}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
