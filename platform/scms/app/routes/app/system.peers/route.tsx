import type { Route } from './+types/route';
import { data } from 'react-router';
import { useCallback, useState } from 'react';
import { JWKS_PATH, type PeerIntegration } from '@curvenote/scms-peer';
import {
  getConfig,
  listPeers,
  readSigningKeys,
  requireScopes,
  withAppSystemContext,
} from '@curvenote/scms-server';
import { PageFrame, scopes, ui } from '@curvenote/scms-core';
import { Network } from 'lucide-react';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@curvenote/design/empty';
import { AddPartnerDialog } from './AddPartnerDialog';
import { DIRECTION_ORDER, DIRECTIONS } from './directions';
import { PartnerCard } from './PartnerCard';
import { ThisScmsPanel } from './ThisScmsPanel';
import { groupPartners, type Partner } from './groupPartners';
import {
  handleAddPeer,
  handleRemovePeer,
  handleSetPeerStatus,
  handleTestConnection,
} from './actionHelpers.server';

export const meta: Route.MetaFunction = () => [
  { title: 'Peers - System Admin' },
  { name: 'description', content: 'Manage the SCMS instances this one trusts' },
];

export async function loader(args: Route.LoaderArgs) {
  await withAppSystemContext(args, [scopes.system.peers.read], { redirectTo: '/app' });
  const config = await getConfig();
  const origin = new URL(config.api.url).origin;
  const peers = await listPeers();
  return {
    peers,
    origin,
    jwksUrl: origin + JWKS_PATH,
    hasKeys: readSigningKeys(config) !== null,
  };
}

const PEER_INTENTS = ['add', 'set-status', 'remove', 'test-connection'];

export async function action(args: Route.ActionArgs) {
  const ctx = await withAppSystemContext(args, []);
  const form = await args.request.formData();
  const intent = String(form.get('intent') ?? '');
  if (PEER_INTENTS.includes(intent)) {
    requireScopes(ctx.user, [scopes.system.peers.manage]);
  }

  if (intent === 'add') {
    return handleAddPeer(ctx, form);
  }
  if (intent === 'set-status') {
    return handleSetPeerStatus(form);
  }
  if (intent === 'remove') {
    return handleRemovePeer(form);
  }
  if (intent === 'test-connection') {
    return handleTestConnection(form);
  }
  return data({ error: { type: 'general' as const, message: 'Unknown intent' } }, { status: 400 });
}

type PartnerListProps = { partners: Partner[] };

function PartnerList({ partners }: PartnerListProps) {
  if (partners.length === 0) {
    return (
      <Empty className="border bg-card">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Network />
          </EmptyMedia>
          <EmptyTitle>No partners yet</EmptyTitle>
          <EmptyDescription>
            Exchange origins with the other SCMS’s admin, then choose whether you send to them or
            receive from them. They add this SCMS on their side too.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return (
    <>
      {partners.map((partner) => (
        <PartnerCard key={partner.origin} partner={partner} />
      ))}
    </>
  );
}

export default function SystemPeersPage({ loaderData }: Route.ComponentProps) {
  const { peers, origin, jwksUrl, hasKeys } = loaderData;
  const partners = groupPartners(peers);
  const [adding, setAdding] = useState<PeerIntegration | null>(null);
  const close = useCallback(() => setAdding(null), []);

  return (
    <PageFrame
      title="Peers"
      description="Other SCMS instances that send submissions to this one or receive them from it. Each side adds the other, then activates it."
    >
      <div className="space-y-6">
        {!hasKeys && (
          <ui.SimpleAlert
            type="warning"
            message={
              <>
                This SCMS has no signing key, so partners can't trust it yet. Run{' '}
                <code>bun run peer:keygen</code> to make one, and put it in
                <code>api.signingKeys</code> in the secrets config.
              </>
            }
          />
        )}
        <ThisScmsPanel origin={origin} jwksUrl={jwksUrl} />
        <section className="space-y-3">
          <div className="flex flex-wrap gap-3 justify-between items-center">
            <h2 className="text-lg font-medium">
              Partners <span className="font-normal text-muted-foreground">{partners.length}</span>
            </h2>
            <div className="flex flex-wrap gap-2">
              {DIRECTION_ORDER.map((integration) => {
                const { Arrow, addButton } = DIRECTIONS[integration];
                return (
                  <ui.Button
                    key={integration}
                    variant="outline"
                    onClick={() => setAdding(integration)}
                  >
                    <Arrow />
                    {addButton}
                  </ui.Button>
                );
              })}
            </div>
          </div>
          <PartnerList partners={partners} />
        </section>
      </div>
      <AddPartnerDialog integration={adding} onClose={close} />
    </PageFrame>
  );
}
