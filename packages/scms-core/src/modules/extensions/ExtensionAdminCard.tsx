import { dump } from 'js-yaml';
import type { ExtensionAdminCardProps } from './types.js';
import * as ui from '../../components/ui/index.js';

export type { ExtensionAdminCardProps };

const capabilityLabels: Record<string, string> = {
  dataModels: 'Data Models',
  inboundEmail: 'Inbound Email',
  navigation: 'Navigation',
  routes: 'Routes',
  task: 'Dashboard Task',
  workflows: 'Workflows',
  checks: 'Checks',
};

export function ExtensionAdminCardFallback({
  name,
  extension,
  record,
  ExtensionIcon,
}: ExtensionAdminCardProps) {
  return (
    <ExtensionAdminCardContent
      name={name}
      capabilities={extension.capabilities}
      record={record}
      ExtensionIcon={ExtensionIcon}
    />
  );
}

export function ExtensionAdminCardContent({
  name,
  capabilities,
  record,
  ExtensionIcon,
  children,
}: {
  name: string;
  capabilities?: string[];
  ExtensionIcon?: React.ComponentType<{ className?: string }> | undefined;
  record?: Record<string, unknown>;
  /** Optional extra items in the row below the config (e.g. extension-specific sections). */
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex gap-3 items-center min-w-0">
        {ExtensionIcon && <ExtensionIcon className="w-6 h-6 shrink-0" />}
        <h2 className="text-xl font-semibold capitalize">{name}</h2>
      </div>
      {record && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">Config</p>
          <pre className="overflow-auto p-3 max-h-96 text-sm rounded-md bg-muted">
            <code className="block font-mono whitespace-pre-wrap break-words">
              <HighlightedYaml source={dump(record)} />
            </code>
          </pre>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:items-start md:gap-6">
        {capabilities && capabilities.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm font-medium text-muted-foreground">Capabilities:</p>
            <div className="flex flex-wrap gap-2">
              {capabilities.map((capability) => (
                <ui.Badge key={capability} variant="secondary">
                  {capabilityLabels[capability] || capability}
                </ui.Badge>
              ))}
            </div>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

const YAML_LINE = /^(\s*(?:-\s+)*)(?:([^\s#'"][^:]*?|'[^']*'|"[^"]*"):(?=\s|$))?(\s*)(.*)$/;

function valueClass(value: string): string {
  if (/^(true|false)$/.test(value)) return 'text-purple-700 dark:text-purple-400';
  if (/^(null|~)$/.test(value)) return 'text-muted-foreground italic';
  if (/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(value)) return 'text-amber-700 dark:text-amber-400';
  return 'text-green-700 dark:text-green-400';
}

/** Colors the YAML that `dump` writes: keys, list dashes, and values by type. */
function HighlightedYaml({ source }: { source: string }) {
  const lines = source.replace(/\n$/, '').split('\n');
  return (
    <>
      {lines.map((line, i) => {
        const match = YAML_LINE.exec(line);
        const [, lead = '', key, gap = '', value = ''] = match ?? [];
        return (
          <span key={i} className="block">
            {match ? (
              <>
                {lead.split(/(-)/).map((part, j) =>
                  part === '-' ? (
                    <span key={j} className="text-muted-foreground">
                      -
                    </span>
                  ) : (
                    part
                  ),
                )}
                {key !== undefined && (
                  <>
                    <span className="text-sky-700 dark:text-sky-400">{key}</span>
                    <span className="text-muted-foreground">:</span>
                  </>
                )}
                {gap}
                {value && <span className={valueClass(value)}>{value}</span>}
              </>
            ) : (
              line
            )}
          </span>
        );
      })}
    </>
  );
}
