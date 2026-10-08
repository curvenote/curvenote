// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { doiServiceConfigIssues, doiServiceFromConfig } from './config.server.js';

const service = { url: 'https://doi.example.com', token: 'tok', origin: 'scms.example.com' };
const config = (doiService: unknown, apiUrl = 'https://scms.example.com/v1') =>
  ({ api: { url: apiUrl }, app: { extensions: { sites: { doiService } } } }) as any;

describe('doiServiceFromConfig', () => {
  it('reads the block, drops a trailing slash, and takes the origin from api.url', () => {
    const block = { url: 'https://doi.example.com/', token: 'tok' };
    expect(doiServiceFromConfig(config(block))).toEqual(service);
  });

  it('names the missing fields, never the values', () => {
    expect(() => doiServiceFromConfig(config({ url: 'https://doi.example.com' }))).toThrow(
      'DOI service config is missing or invalid: app.extensions.sites.doiService.token',
    );
  });

  it('keeps the port out of the origin, which the service does not accept', () => {
    const block = { url: 'https://doi.example.com', token: 'tok' };
    expect(doiServiceFromConfig(config(block, 'http://localhost:3031/v1')).origin).toBe(
      'localhost',
    );
  });

  it('says why a url with credentials is refused', () => {
    const block = { url: 'https://user:pw@doi.example.com', token: 'tok' };
    expect(() => doiServiceFromConfig(config(block))).toThrow(
      'DOI service config is missing or invalid: app.extensions.sites.doiService.url (must not carry a username, password, query or fragment)',
    );
  });

  it('throws when the block is absent', () => {
    expect(() => doiServiceFromConfig(config(undefined))).toThrow('DOI service config');
  });
});

describe('doiServiceConfigIssues', () => {
  it('has none for a block registration accepts', () => {
    expect(doiServiceConfigIssues({ url: 'https://doi.example.com', token: 'tok' })).toEqual([]);
  });

  it.each(['doi.example.com', 'ftp://doi.example.com', 'https://localhost'])(
    'says %s is not a valid http(s) URL, which registration refuses',
    (url) => {
      expect(doiServiceConfigIssues({ url, token: 'tok' })).toEqual([
        'app.extensions.sites.doiService.url is not a valid http(s) URL',
      ]);
    },
  );

  it.each([
    'https://user:pw@doi.example.com',
    'https://doi.example.com/?token=abc',
    'https://doi.example.com/#v1',
  ])('refuses %s, which no request to the service API can be built from', (url) => {
    expect(doiServiceConfigIssues({ url, token: 'tok' })).toEqual([
      'app.extensions.sites.doiService.url must not carry a username, password, query or fragment',
    ]);
  });

  it('says an absent or empty field is not set', () => {
    expect(doiServiceConfigIssues({ token: '' })).toEqual([
      'app.extensions.sites.doiService.url is not set',
      'app.extensions.sites.doiService.token is not set',
    ]);
  });

  it.each([undefined, null])('says the block is not set when it is %s', (block) => {
    expect(doiServiceConfigIssues(block)).toEqual(['app.extensions.sites.doiService is not set']);
  });

  it('says a block that is not an object is invalid', () => {
    expect(doiServiceConfigIssues('tok')).toEqual(['app.extensions.sites.doiService is invalid']);
  });

  it('says a value of the wrong type is invalid', () => {
    expect(doiServiceConfigIssues({ url: 'https://doi.example.com', token: 5 })).toEqual([
      'app.extensions.sites.doiService.token is invalid',
    ]);
  });
});
