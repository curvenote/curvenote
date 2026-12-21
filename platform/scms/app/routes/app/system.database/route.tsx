import type { Route } from './+types/route';
import { getPrismaClient, withAppSystemContext } from '@curvenote/scms-server';
import {
  PageFrame,
  SystemAdminBadge,
  getBrandingFromMetaMatches,
  joinPageTitle,
  scopes,
  ui,
} from '@curvenote/scms-core';
import { Database, Lock, LockOpen, ShieldAlert, ShieldCheck } from 'lucide-react';
import { checkDatabaseTlsCached } from './databaseTlsCheck.server.js';
import {
  describeDatabaseTls,
  type DatabasePoolerKind,
  type DatabaseTlsLevel,
  type SafeLibpqCompat,
  type SafeSslMode,
} from './databaseTlsStatus.server.js';

export const meta: Route.MetaFunction = ({ matches }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('Database', 'System Administration', branding.title) }];
};

/**
 * The status describes this server's own connection to the database and is shown to a system
 * admin, so no cache may keep it: `no-store` for the browser, `private` for any proxy in front of
 * it. React Router applies a route's headers to the document and to the `.data` request a
 * client-side navigation makes (`getDocumentHeaders`, called on both paths).
 */
export const headers: Route.HeadersFunction = () => ({
  'Cache-Control': 'private, no-store',
});

/**
 * The page reads the connection the app itself uses: `getPrismaClient` builds (or returns) the
 * client, which registers its `pg.Pool`, and `checkDatabaseTls` borrows a connection from that
 * pool. A pool of its own would prove nothing about how the app reaches the database. The check
 * is cached for a few seconds (`databaseTlsCheck.server.ts`) so reloads cannot hold several of
 * that pool's connections at once.
 *
 * The screen is read-only and has no actions, so `system:database:read` is the only
 * scope it asks for, granted to ADMIN by the migration 20261211120000_database_scope.
 * `routeGate.test.ts` pins both halves: without the scope the request is redirected, with it the
 * page loads, and neither depends on the `system:admin` half of the gate.
 */
export async function loader(args: Route.LoaderArgs) {
  const ctx = await withAppSystemContext(args, [scopes.system.database.read], {
    redirectTo: '/app',
  });
  await getPrismaClient();
  const check = await checkDatabaseTlsCached();
  return describeDatabaseTls({
    check,
    caCertificate: ctx.$config.api?.databaseCACertificate,
    databaseUrl: ctx.$config.api?.databaseUrl,
  });
}

const LEVEL_BADGE: Record<DatabaseTlsLevel, 'success' | 'warning' | 'destructive'> = {
  verified: 'success',
  encrypted: 'warning',
  'not-encrypted': 'destructive',
  failed: 'destructive',
};

function LevelIcon({ level }: { level: DatabaseTlsLevel }) {
  const className = 'w-6 h-6 shrink-0';
  if (level === 'verified') return <ShieldCheck className={className} aria-hidden />;
  if (level === 'encrypted') return <Lock className={className} aria-hidden />;
  if (level === 'not-encrypted') return <LockOpen className={className} aria-hidden />;
  return <ShieldAlert className={className} aria-hidden />;
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-1 py-2 border-b sm:grid-cols-3 last:border-b-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="font-mono text-sm break-all sm:col-span-2">{value}</dd>
    </div>
  );
}

/** The certificate's subject reaches this page as which kind of host it named, never as the name. */
const POOLER_LABELS: Record<DatabasePoolerKind, string> = {
  shared: 'Shared pooler',
  dedicated: 'Dedicated pooler',
  other: 'Not a Supabase host',
};

/** A value the check could not read, rather than an empty row. */
const UNKNOWN = <span className="font-sans text-muted-foreground">Not reported</span>;

function yesNo(value: boolean) {
  return value ? 'Yes' : 'No';
}

/**
 * A URL parameter, as the loader allowlisted it: a value pg knows, nothing, or a value pg does not
 * know. The raw value is never shown, as a password with an unencoded `?` in it lands in the query.
 */
function SslParam({ value }: { value: SafeSslMode | SafeLibpqCompat }) {
  if (value === null) return <span className="font-sans">Not set</span>;
  if (value === 'unrecognized')
    return <span className="font-sans">Set to a value pg does not know</span>;
  return <>{value}</>;
}

export default function SystemDatabase({ loaderData }: Route.ComponentProps) {
  const { level, label, explanation, connection, error, configuration, warnings } = loaderData;
  const { ca } = configuration;

  return (
    <PageFrame
      title="Database"
      description="How this server reaches the database, and whether that connection is encrypted and verified."
    >
      <div className="flex gap-2 items-center mb-6">
        <SystemAdminBadge />
      </div>

      <div className="space-y-6 max-w-3xl">
        <ui.Card className="p-6 bg-card">
          <div className="flex gap-3 items-start">
            <LevelIcon level={level} />
            <div className="space-y-2">
              <div className="flex gap-2 items-center">
                <h2 className="text-lg font-semibold">Connection status</h2>
                <ui.Badge variant={LEVEL_BADGE[level]}>{label}</ui.Badge>
              </div>
              <p className="text-sm text-muted-foreground">{explanation}</p>
              {error && <p className="font-mono text-sm text-destructive">{error}</p>}
            </div>
          </div>
        </ui.Card>

        {warnings.map((warning) => (
          <ui.SimpleAlert key={warning} type="warning" message={warning} />
        ))}

        <ui.Card className="p-6 bg-card">
          <h2 className="flex gap-2 items-center mb-1 text-lg font-semibold">
            <Database className="w-5 h-5" aria-hidden />
            Connection
          </h2>
          <p className="mb-4 text-sm text-muted-foreground">
            Read from a connection taken out of the pool this server already uses, and released
            again.
          </p>
          <dl>
            <Row label="Encrypted" value={connection ? yesNo(connection.encrypted) : UNKNOWN} />
            <Row
              label="Certificate verified"
              value={connection ? yesNo(connection.verified) : UNKNOWN}
            />
            <Row
              label="Verification error"
              value={connection?.authorizationError ?? <span className="font-sans">None</span>}
            />
            <Row label="TLS protocol" value={connection?.protocol ?? UNKNOWN} />
            <Row label="Cipher" value={connection?.cipher ?? UNKNOWN} />
          </dl>
        </ui.Card>

        <ui.Card className="p-6 bg-card">
          <h2 className="mb-1 text-lg font-semibold">Server certificate</h2>
          <p className="mb-4 text-sm text-muted-foreground">
            The certificate the database presented on this connection. Its subject names the host,
            so this page says only which kind of host that was.
          </p>
          <dl>
            <Row
              label="Pooler"
              value={
                connection?.certificate ? (
                  <span className="font-sans">{POOLER_LABELS[connection.certificate.pooler]}</span>
                ) : (
                  UNKNOWN
                )
              }
            />
            <Row label="Issuer (CN)" value={connection?.certificate?.issuerCommonName ?? UNKNOWN} />
            <Row label="Valid from" value={connection?.certificate?.validFrom ?? UNKNOWN} />
            <Row label="Valid to" value={connection?.certificate?.validTo ?? UNKNOWN} />
          </dl>
        </ui.Card>

        <ui.Card className="p-6 bg-card">
          <h2 className="mb-1 text-lg font-semibold">Configuration</h2>
          <p className="mb-4 text-sm text-muted-foreground">
            From <code className="font-mono text-xs">api.databaseCACertificate</code> and the query
            parameters of <code className="font-mono text-xs">api.databaseUrl</code>. The URL
            itself, its host and its credentials are never shown.
          </p>
          <dl>
            <Row label="CA configured" value={yesNo(configuration.caConfigured)} />
            <Row label="CA subject (CN)" value={ca?.subject ?? UNKNOWN} />
            <Row label="CA expires on" value={ca?.expiresOn ?? UNKNOWN} />
            <Row label="CA SHA-256 fingerprint" value={ca?.fingerprint ?? UNKNOWN} />
            <Row label="sslmode" value={<SslParam value={configuration.sslmode} />} />
            <Row label="uselibpqcompat" value={<SslParam value={configuration.uselibpqcompat} />} />
            <Row
              label="What pg does with these"
              value={<span className="font-sans">{configuration.effectiveModeLabel}</span>}
            />
          </dl>
        </ui.Card>

        <ui.Card className="p-6 bg-card">
          <h2 className="mb-2 text-lg font-semibold">What this page does not cover</h2>
          <ul className="space-y-2 text-sm list-disc list-inside text-muted-foreground">
            <li>
              The database provider&rsquo;s own Enforce SSL setting, which refuses connections
              without TLS at the server. Check it in the provider&rsquo;s dashboard.
            </li>
            <li>
              Other serverless instances of this app. Each builds its own pool, and this page can
              only read the instance that served this request.
            </li>
            <li>
              The direct connection migrations use (
              <code className="font-mono text-xs">DIRECT_URL</code>
              ), which the app does not open.
            </li>
          </ul>
        </ui.Card>
      </div>
    </PageFrame>
  );
}
