import { BookOpen, KeyRound, Terminal } from 'lucide-react';
import { cn } from '@curvenote/scms-core';

const code = 'font-mono text-xs text-foreground';

/**
 * How to use a token, under the list. Never with a token filled in, and never a command that
 * would put one in shell history.
 */
export function TokensHelp({ apiUrl }: { apiUrl: string }) {
  return (
    <div className="border border-border">
      <div className="grid gap-px bg-border sm:grid-cols-3">
        <HelpCard icon={Terminal} title="Curvenote CLI">
          Run <code className={code}>curvenote token set</code> and paste the token when it asks, so
          it stays out of your shell history. <code className={code}>curvenote token check</code>{' '}
          tells you if it still works.
        </HelpCard>
        <HelpCard icon={KeyRound} title="Scripts and CI">
          Keep it in a secret store, like your CI’s secrets, and pass it as{' '}
          <code className={code}>CURVENOTE_TOKEN</code>. Never commit it. One token per place makes
          revoking painless.
        </HelpCard>
        <HelpCard icon={BookOpen} title="The API">
          Send <code className={code}>Authorization: Bearer &lt;token&gt;</code> to{' '}
          <span className="text-foreground">{apiUrl}</span>.
        </HelpCard>
      </div>
    </div>
  );
}

function HelpCard({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof KeyRound;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="p-4 bg-background">
      <p className="mb-1.5 flex items-center gap-2 text-sm font-medium">
        <Icon className="size-4 text-muted-foreground" />
        {title}
      </p>
      <p className="text-xs leading-relaxed text-muted-foreground">{children}</p>
    </div>
  );
}

/** Tokens and AI agents: what not to do. Shown under the token when it is made. */
export function AgentWarning({ className }: { className?: string }) {
  return (
    <p className={cn('text-xs leading-relaxed text-muted-foreground', className)}>
      Don’t paste a token into an AI agent or chat: anything in the conversation can be logged, kept
      or repeated. If an agent needs access, set the token up yourself with{' '}
      <code className="font-mono text-foreground">curvenote token set</code> or a secret, and let
      the agent use the CLI.
    </p>
  );
}
