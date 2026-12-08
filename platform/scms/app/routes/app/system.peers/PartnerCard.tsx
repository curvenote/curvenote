import { PeerRow } from './PeerRow';
import type { Partner } from './groupPartners';

type PartnerCardProps = { partner: Partner };

export function PartnerCard({ partner }: PartnerCardProps) {
  return (
    <article className="rounded-md border bg-card border-border">
      <h3 className="px-4 py-3 text-base font-semibold break-all border-b border-border">
        {partner.host}
      </h3>
      <div className="divide-y divide-border">
        {partner.peers.map((peer) => (
          <PeerRow key={peer.id} peer={peer} host={partner.host} />
        ))}
      </div>
    </article>
  );
}
