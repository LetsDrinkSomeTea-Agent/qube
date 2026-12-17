import { Badge } from '@/components/ui/badge';
import { describeState } from '@/lib/tunnel';
import type { TunnelState } from '@/types/tunnel';

export function TunnelBadge({ state }: { state: TunnelState }) {
  const { label, badgeClass } = describeState(state);
  return <Badge className={badgeClass}>{label}</Badge>;
}
