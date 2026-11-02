// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { buildSubmitToVenue } from './submitToVenue';

function sentTo(siteName: string, status: string) {
  return { status, submission: { site: { name: siteName } } };
}

function site(name: string, title: string, metadata: unknown = {}) {
  return { name, title, description: null, metadata };
}

const v1 = {
  id: 'wv-1',
  draft: false,
  date_created: '2026-01-01T00:00:00.000Z',
  submissionVersions: [sentTo('agrogeo', 'PUBLISHED')],
};
const v2 = {
  id: 'wv-2',
  draft: false,
  date_created: '2026-02-01T00:00:00.000Z',
  submissionVersions: [sentTo('neuro-letters', 'PENDING'), sentTo('test-site', 'DRAFT')],
};
const v3Draft = {
  id: 'wv-3',
  draft: true,
  date_created: '2026-03-01T00:00:00.000Z',
  submissionVersions: [],
};

describe('buildSubmitToVenue', () => {
  it('sends the newest completed version, numbered among all versions, whatever the input order', () => {
    const { version } = buildSubmitToVenue([v1, v3Draft, v2], []);

    expect(version).toEqual({ id: 'wv-2', number: 2 });
  });

  it('marks only the venues the sent version reached, leaving out drafts', () => {
    const { sites } = buildSubmitToVenue(
      [v3Draft, v2, v1],
      [
        site('agrogeo', 'AgroGeo'),
        site('neuro-letters', 'Neuro Letters'),
        site('test-site', 'Test Site'),
      ],
    );

    expect(sites.map(({ name, alreadySubmitted }) => [name, alreadySubmitted])).toEqual([
      ['agrogeo', false],
      ['neuro-letters', true],
      ['test-site', false],
    ]);
  });

  it('does not mark a venue that only has a CLI preview of the sent version', () => {
    const v2Preview = { ...v2, submissionVersions: [sentTo('neuro-letters', 'INCOMPLETE')] };
    const { sites } = buildSubmitToVenue([v2Preview], [site('neuro-letters', 'Neuro Letters')]);

    expect(sites[0]?.alreadySubmitted).toBe(false);
  });

  it('reads the light and dark logos from the site metadata', () => {
    const { sites } = buildSubmitToVenue(
      [v2],
      [site('agrogeo', 'AgroGeo', { logo: 'agrogeo.png', logo_dark: 'agrogeo-dark.png', x: 1 })],
    );

    expect(sites[0]).toEqual({
      name: 'agrogeo',
      title: 'AgroGeo',
      description: null,
      logo: 'agrogeo.png',
      logo_dark: 'agrogeo-dark.png',
      alreadySubmitted: false,
    });
  });

  it('has no version to send while every version is a draft', () => {
    expect(buildSubmitToVenue([v3Draft], [site('test-site', 'Test Site')]).version).toBeNull();
  });
});
