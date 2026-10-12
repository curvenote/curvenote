// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { buildRequestHelpFormData } from './requestHelpFormData.js';

const location = { pathname: '/app/works/w1/details', search: '?tab=checks', hash: '#doi' };

describe('buildRequestHelpFormData', () => {
  it('sends the page the user is on, with its query string and hash', () => {
    const formData = buildRequestHelpFormData({ message: 'Help', location });

    expect(formData.get('currentPage')).toBe('/app/works/w1/details?tab=checks#doi');
  });

  it('sends the page a screen passes instead of the one the user is on', () => {
    const formData = buildRequestHelpFormData({
      message: 'Help',
      location,
      currentPage: '/app/sites/journal/submissions/s1',
    });

    expect(formData.get('currentPage')).toBe('/app/sites/journal/submissions/s1');
  });

  it('sends an empty page a screen passes instead of the one the user is on', () => {
    const formData = buildRequestHelpFormData({ message: 'Help', location, currentPage: '' });

    expect(formData.get('currentPage')).toBe('');
  });

  it('sends the orcid and no intent when only an orcid is given', () => {
    const formData = buildRequestHelpFormData({
      message: 'Help',
      location,
      orcid: '0000-0001-2345-6789',
    });

    expect(formData.getAll('orcid')).toEqual(['0000-0001-2345-6789']);
    expect(formData.has('intent')).toBe(false);
  });

  it('sends context fields instead of the orcid when context is given', () => {
    const formData = buildRequestHelpFormData({
      message: 'Help',
      location,
      orcid: '0000-0001-2345-6789',
      context: { orcid: '0000-0009-8765-4321', publicationId: 'p1' },
      intent: 'general-help',
    });

    expect(formData.getAll('orcid')).toEqual(['0000-0009-8765-4321']);
    expect(formData.get('publicationId')).toBe('p1');
    expect(formData.get('intent')).toBe('general-help');
  });

  it('sends the publication with empty strings for missing fields', () => {
    const formData = buildRequestHelpFormData({
      message: 'Help',
      location,
      publication: { id: 'p1', title: 'Gene regulation', journal: { doi: '10.1234/abc' } },
    });

    expect(JSON.parse(formData.get('publicationData') as string)).toEqual({
      id: 'p1',
      title: 'Gene regulation',
      compliant: false,
      everNonCompliant: false,
      dateResolved: '',
      pmid: '',
      pmcid: '',
      journal: { doi: '10.1234/abc', complianceIssueType: '', complianceIssueStatus: '' },
      preprint: { doi: '', complianceIssueType: '', complianceIssueStatus: '' },
    });
  });
});
