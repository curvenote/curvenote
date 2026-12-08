import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { ui } from '@curvenote/scms-core';

type CopyRowProps = { label: string; value: string };

function CopyRow({ label, value }: CopyRowProps) {
  const [copied, setCopied] = useState(false);
  const Icon = copied ? Check : Copy;

  function copy() {
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopied(true);
    ui.toastSuccess(`${label} copied`);
    setTimeout(() => setCopied(false), 1200);
  }

  return (
    <div className="flex flex-wrap gap-x-6 items-center px-4 py-2 border-b last:border-b-0 border-border">
      <span className="w-full text-xs text-muted-foreground sm:w-28 sm:text-sm">{label}</span>
      <code className="flex-1 min-w-0 font-mono text-[13px] break-all">{value}</code>
      <ui.Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={copy}
      >
        <Icon />
      </ui.Button>
    </div>
  );
}

type ThisScmsPanelProps = { origin: string; jwksUrl: string };

export function ThisScmsPanel({ origin, jwksUrl }: ThisScmsPanelProps) {
  return (
    <section className="space-y-2">
      <h2 className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
        This SCMS
      </h2>
      <div className="rounded-md border bg-card border-border">
        <CopyRow label="Origin" value={origin} />
        <CopyRow label="Key page" value={jwksUrl} />
      </div>
    </section>
  );
}
