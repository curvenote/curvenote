import type { PeerIntegration } from '@curvenote/scms-peer';
import { DIRECTIONS } from './directions';

type DirectionLabelProps = { integration: PeerIntegration };

export function DirectionLabel({ integration }: DirectionLabelProps) {
  const { Arrow, label } = DIRECTIONS[integration];
  return (
    <span className="flex gap-2 items-center font-medium">
      <Arrow aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      {label}
    </span>
  );
}
