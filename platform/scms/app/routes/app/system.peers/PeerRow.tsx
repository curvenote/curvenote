import { useState } from 'react';
import { useFetcher } from 'react-router';
import { Activity, EllipsisVertical, Loader2, PowerOff, Trash2 } from 'lucide-react';
import { cn, ui } from '@curvenote/scms-core';
import type { PeerStatus } from '@curvenote/scms-peer';
import type { PeerDTO } from '@curvenote/scms-server';
import {
  describeOutcome,
  isActionError,
  type ActionError,
  type ActionResult,
  type TestResult,
} from './describeOutcome';
import { DirectionLabel } from './DirectionLabel';
import { DIRECTIONS } from './directions';
import { RemovePeerDialog } from './RemovePeerDialog';
import { stopCopy } from './stopCopy';
import { useResultToasts } from './useResultToasts';
import { Spinner } from '@curvenote/design/spinner';

const BADGES = {
  ACTIVE: { label: 'Active', variant: 'green' },
  INACTIVE: { label: 'Inactive', variant: 'secondary' },
} as const;

const NEXT_STEPS: Record<PeerStatus, string | null> = {
  ACTIVE: null,
  INACTIVE: 'Their requests are refused until you activate it',
};

const TONES = {
  muted: cn('text-muted-foreground'),
  ok: cn('text-success'),
  fail: cn('text-destructive'),
};

type Message = { tone: keyof typeof TONES; text: string; busy?: boolean };

type Tester = ReturnType<typeof useFetcher<TestResult | ActionError>>;

type MessageInput = { peer: PeerDTO; host: string; tester: Tester };

function messageFor({ peer, host, tester }: MessageInput): Message | null {
  if (tester.state !== 'idle') {
    return { tone: 'muted', text: 'Testing the connection', busy: true };
  }
  const result = tester.data;
  if (result && !isActionError(result)) {
    const text = describeOutcome(result.outcome, host);
    if (result.outcome.ok) {
      return { tone: 'ok', text };
    }
    return { tone: 'fail', text };
  }
  const nextStep = NEXT_STEPS[peer.status];
  if (nextStep) {
    return { tone: 'muted', text: nextStep };
  }
  return null;
}

type PeerRowProps = { peer: PeerDTO; host: string };

export function PeerRow({ peer, host }: PeerRowProps) {
  const changer = useFetcher<ActionResult>();
  const tester = useFetcher<TestResult | ActionError>({
    key: `peer-test-${peer.id}-${peer.status}`,
  });
  const [confirming, setConfirming] = useState(false);
  useResultToasts(changer);
  useResultToasts(tester);
  const busy = changer.state !== 'idle' || tester.state !== 'idle';
  const badge = BADGES[peer.status];
  const message = messageFor({ peer, host, tester });
  const stop = stopCopy({
    integration: peer.integration,
    host,
    canDeactivate: peer.status === 'ACTIVE',
  });

  function setStatus(status: PeerStatus) {
    changer.submit({ intent: 'set-status', id: peer.id, status }, { method: 'post' });
  }

  function remove() {
    setConfirming(false);
    changer.submit({ intent: 'remove', id: peer.id }, { method: 'post' });
  }

  function test() {
    tester.submit({ intent: 'test-connection', id: peer.id }, { method: 'post' });
  }

  let deactivateInstead: (() => void) | undefined;
  if (peer.status === 'ACTIVE') {
    deactivateInstead = () => {
      setConfirming(false);
      setStatus('INACTIVE');
    };
  }

  return (
    <div
      className={cn('flex flex-wrap gap-x-4 gap-y-1 items-center px-4 py-3', busy && 'opacity-70')}
    >
      <div className="flex flex-wrap flex-1 order-1 gap-2 items-center min-w-60">
        <DirectionLabel integration={peer.integration} />
        <ui.Badge variant={badge.variant}>{badge.label}</ui.Badge>
      </div>
      {message && (
        <p
          role="status"
          className={cn(
            'flex order-2 gap-1.5 items-center pl-6 text-[13px] basis-full sm:order-3',
            TONES[message.tone],
          )}
        >
          {message.busy && <Loader2 className="animate-spin size-3.5" />}
          {message.text}
        </p>
      )}
      <div className="flex order-3 gap-1 items-center ml-auto sm:order-2">
        {peer.status === 'INACTIVE' && (
          <ui.Button
            size="sm"
            disabled={changer.state !== 'idle' || busy}
            onClick={() => setStatus('ACTIVE')}
          >
            {changer.state !== 'idle' && <Spinner data-icon="inline-start" />}
            Activate
          </ui.Button>
        )}
        <ui.Menu>
          <ui.MenuTrigger asChild>
            <ui.Button
              variant="ghost"
              size="icon-sm"
              disabled={busy}
              aria-label={`Actions for ${host}, ${DIRECTIONS[peer.integration].label}`}
            >
              <EllipsisVertical />
            </ui.Button>
          </ui.MenuTrigger>
          <ui.MenuContent align="end" className="w-auto min-w-48">
            <ui.MenuItem onSelect={test} className="flex gap-2 items-center">
              <Activity className="size-4" />
              Test connection
            </ui.MenuItem>
            {peer.status === 'ACTIVE' && (
              <ui.MenuItem
                onSelect={() => setStatus('INACTIVE')}
                className="flex gap-2 items-center"
              >
                <PowerOff className="size-4" />
                Deactivate
              </ui.MenuItem>
            )}
            <ui.MenuSeparator />
            <ui.MenuItem
              onSelect={() => setConfirming(true)}
              className="flex gap-2 items-center group/remove"
            >
              <Trash2 className="transition-colors size-4 group-data-[highlighted]/remove:text-destructive" />
              {stop.action}
            </ui.MenuItem>
          </ui.MenuContent>
        </ui.Menu>
      </div>
      <RemovePeerDialog
        open={confirming}
        onOpenChange={setConfirming}
        copy={stop}
        onRemove={remove}
        onDeactivate={deactivateInstead}
      />
    </div>
  );
}
