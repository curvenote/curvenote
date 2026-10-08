// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { hasCrossrefBlock, registrationCredentialsFromConfig } from './config.server.js';

const crossref = {
  host: 'https://crossref.example.com',
  depositorEmail: 'doi@curvenote.com',
  password: 'secret',
  prefix: '10.62329',
  role: 'curv',
  resourceUrlBase: 'https://doi.example.com',
};
const doiService = { url: 'https://doi.example.com', token: 't' };
const config = (sites: object) =>
  ({ api: { url: 'https://scms.example.com/v1' }, app: { extensions: { sites } } }) as any;

describe('registrationCredentialsFromConfig', () => {
  it('returns the Crossref credentials when the DOI service is configured too', () => {
    expect(registrationCredentialsFromConfig(config({ crossref, doiService }))).toMatchObject({
      prefix: '10.62329',
      role: 'curv',
    });
  });

  it('throws without the DOI service config, so no DOI is registered that cannot resolve', () => {
    expect(() => registrationCredentialsFromConfig(config({ crossref }))).toThrow(
      'app.extensions.sites.doiService',
    );
  });

  it('names the Crossref fields when Crossref is not configured', () => {
    expect(() => registrationCredentialsFromConfig(config({ doiService }))).toThrow(
      'app.extensions.sites.crossref',
    );
  });
});

describe('hasCrossrefBlock', () => {
  it.each([
    ['a full block', crossref],
    ['an empty block', {}],
    ['not an object', 'x'],
  ])('says the deployment registers DOIs when crossref is %s', (_, block) => {
    expect(hasCrossrefBlock({ crossref: block })).toBe(true);
  });

  it.each([undefined, null])('says it does not when crossref is %s', (block) => {
    expect(hasCrossrefBlock({ crossref: block })).toBe(false);
    expect(hasCrossrefBlock(undefined)).toBe(false);
  });
});
