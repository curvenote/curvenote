import { useFetcher } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { CheckCircle2, XCircle } from 'lucide-react';
import {
  DOI_SERVICE_TEST_INTENT,
  type DoiServiceAdminConfig,
  type DoiServiceTestResult,
} from './doiServiceAdmin.js';
import { Spinner } from '@curvenote/design/spinner';

export function DoiServicePanel({ config }: { config: DoiServiceAdminConfig }) {
  const fetcher = useFetcher<DoiServiceTestResult>();
  const busy = fetcher.state !== 'idle';
  const result = fetcher.data;
  const problem = config.configProblem;

  return (
    <div className="space-y-3 md:col-span-2">
      <div>
        <p className="text-sm font-medium text-muted-foreground">DOI service</p>
        <p className="text-sm text-muted-foreground">
          Each registered DOI is added here so it resolves to its article. Test connection calls{' '}
          <code className="font-mono text-xs">GET /v1/dois</code> with the configured token.
        </p>
      </div>
      {problem?.blocksRegistration && <ui.SimpleAlert type="warning" message={problem.message} />}
      {problem && !problem.blocksRegistration && (
        <p className="text-sm text-muted-foreground">{problem.message}</p>
      )}
      <table className="w-full font-mono text-sm border-collapse">
        <tbody>
          <tr className="border-b border-border">
            <td className="py-1.5 pr-4 text-muted-foreground whitespace-nowrap">url</td>
            <td className="py-1.5 break-all">{config.url || 'not set'}</td>
          </tr>
          <tr className="border-b border-border">
            <td className="py-1.5 pr-4 text-muted-foreground whitespace-nowrap">token</td>
            <td className="py-1.5">{config.token || 'not set'}</td>
          </tr>
        </tbody>
      </table>
      <div className="flex flex-wrap gap-4 items-center">
        <ui.Button
          type="button"
          size="sm"
          disabled={busy || problem !== null}
          onClick={() => {
            const fd = new FormData();
            fd.set('intent', DOI_SERVICE_TEST_INTENT);
            fetcher.submit(fd, { method: 'post' });
          }}
        >
          {busy && <Spinner data-icon="inline-start" />}
          Test connection
        </ui.Button>
        <div role="status">
          {result && 'success' in result && (
            <span className="inline-flex gap-2 items-center text-sm text-green-700 dark:text-green-400">
              <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden />
              Service is up · DOIs are added under origin {result.origin}
            </span>
          )}
          {result && 'error' in result && (
            <span className="inline-flex gap-2 items-center text-sm text-red-700 dark:text-red-400">
              <XCircle className="w-5 h-5 shrink-0" aria-hidden />
              Test failed · {result.error.message}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
