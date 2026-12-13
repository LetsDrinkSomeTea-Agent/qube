import { Badge } from '@/components/ui/badge';

/** Laufzustand eines Servers: "Running" oder (jeder andere Zustand) "Stopped". */
export function StatusBadge({ status }: { status: string }) {
  return status.toLowerCase() === 'running' ? (
    <Badge className="bg-green-600">Running</Badge>
  ) : (
    <Badge className="bg-red-500">Stopped</Badge>
  );
}
