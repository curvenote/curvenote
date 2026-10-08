// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { getSafeDoiServiceConfig } from './doiServiceAdmin.server.js';

const crossref = { depositorEmail: 'x@example.com' };
const doiService = { url: 'https://doi.example.com', token: 'tok' };

describe('getSafeDoiServiceConfig', () => {
  it('shows the url, only whether a token is set, and no problem for a valid block', () => {
    expect(getSafeDoiServiceConfig({ crossref, doiService })).toEqual({
      url: 'https://doi.example.com',
      token: '****************',
      configProblem: null,
    });
  });

  it('shows only the origin and path of the url', () => {
    const url = 'https://user:pw@doi.example.com/base?token=abc#v1';
    expect(getSafeDoiServiceConfig({ doiService: { url, token: 'tok' } }).url).toBe(
      'https://doi.example.com/base',
    );
  });

  it('says DOI registration is blocked, naming every field, where the deployment registers DOIs', () => {
    expect(
      getSafeDoiServiceConfig({ crossref, doiService: { url: 'doi.example.com' } }).configProblem,
    ).toEqual({
      blocksRegistration: true,
      message:
        'DOI registration is blocked: app.extensions.sites.doiService.url is not a valid http(s) URL and app.extensions.sites.doiService.token is not set.',
    });
  });

  it('says only that the test is disabled where the deployment does not register DOIs', () => {
    expect(getSafeDoiServiceConfig({}).configProblem).toEqual({
      blocksRegistration: false,
      message: 'Test connection is disabled: app.extensions.sites.doiService is not set.',
    });
  });
});
