// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { extension } from './server.js';

describe('sites extension jobs', () => {
  it('registers the Crossref deposit and poll handlers, failing their DOI attempt, adding DOIs to the DOI service, and emailing the outcome', () => {
    const jobs = extension.getJobs!();
    expect(jobs.map((j) => j.jobType)).toEqual([
      'CROSSREF_DEPOSIT',
      'CROSSREF_POLL',
      'DOI_DEPOSIT_FAIL',
      'DOI_SERVICE_ADD',
      'DOI_NOTIFY',
    ]);
    expect(jobs.every((j) => typeof j.handler === 'function')).toBe(true);
  });
});

describe('sites extension admin', () => {
  it('shows the DOI service config without its token', () => {
    const safe = extension.getSafeAdminConfig!({
      doiService: { url: 'https://doi.example.com', token: 'tok' },
    });
    expect(safe.doiService).toEqual({
      url: 'https://doi.example.com',
      token: '****************',
      configProblem: null,
    });
  });

  it('registers the DOI service test connection and the sites router intents', () => {
    const names = extension.getExtensionAdminActionHandlers!().map((h) => h.name);
    expect(names).toEqual([
      'sites-doi-service-test-connection',
      'sites-router-list',
      'sites-router-create',
      'sites-router-update',
      'sites-router-delete',
    ]);
  });
});
