// Shapes from Elemental Microscopy EM000009 (10.69761/hwxv7962): myst.yml and the public article,
// 2026-09-29. Two of the six authors; abstract shortened.
import type { DepositSource } from '../types.js';
import { lapalmaSource } from './source.lapalma.js';

export function em000009Source(overrides: Partial<DepositSource> = {}): DepositSource {
  return lapalmaSource({
    submissionVersionId: 'sv-em000009',
    siteId: 'site-microscopy',
    kind: { title: 'Computational Article', doiContentType: 'JOURNAL_ARTICLE' },
    siteTitle: 'Elemental Microscopy',
    doiConfig: {
      status: 'ACTIVE',
      prefix: '10.69761',
      role: 'msa',
      mode: 'CURVENOTE_PREFIX',
      prefix_owner: null,
    },
    journal: { title: 'Elemental Microscopy', abbrevTitle: 'EM', doi: '10.69761/EM' },
    siteUrl: 'https://www.elementalmicroscopy.org',
    dates: { submissionPublished: '2025-10-21', workVersion: '2025-10-22' },
    frontmatter: {
      title:
        'Unveiling Interfaces and Structures: Cryogenic Laser Ablation and Plasma Focused Ion Beam Techniques for Complex and Beam-Sensitive Systems',
      authors: [
        {
          id: 'rgannon',
          name: 'Renae Gannon',
          nameParsed: { literal: 'Renae Gannon', given: 'Renae', family: 'Gannon' },
          orcid: '0000-0002-8937-3262',
          affiliations: ['nrel'],
        },
        {
          id: 'srandolph',
          name: 'Steven Randolph',
          nameParsed: { literal: 'Steven Randolph', given: 'Steven', family: 'Randolph' },
          orcid: '0000-0001-9707-4337',
          affiliations: ['ornl'],
        },
      ],
      affiliations: [
        { id: 'nrel', name: 'National Renewable Energy Laboratory', ror: '036266993' },
        { id: 'ornl', name: 'Oak Ridge National Laboratory', ror: '01qz5mb56' },
      ],
    },
    abstractMdast: {
      type: 'root',
      children: [
        {
          type: 'block',
          data: { part: 'abstract' },
          children: [
            {
              type: 'paragraph',
              children: [
                {
                  type: 'text',
                  value: 'Cryogenic laser ablation prepares large multiphase volumes.',
                },
              ],
            },
          ],
        },
      ],
    },
    savedAuthors: [],
    citations: {},
    ...overrides,
  });
}
