import type { Location } from 'react-router';

export type HelpRequestPublication = {
  id: string;
  title?: string;
  compliant?: boolean;
  everNonCompliant?: boolean;
  dateResolved?: string;
  pmid?: string;
  pmcid?: string;
  journal?: {
    doi?: string;
    complianceIssueType?: string;
    complianceIssueStatus?: string;
  };
  preprint?: {
    doi?: string;
    complianceIssueType?: string;
    complianceIssueStatus?: string;
  };
};

type RequestHelpFormInput = {
  message: string;
  location: Pick<Location, 'pathname' | 'search' | 'hash'>;
  currentPage?: string;
  intent?: string;
  context?: Record<string, string>;
  orcid?: string;
  publication?: HelpRequestPublication;
};

export function buildRequestHelpFormData({
  message,
  location,
  currentPage,
  intent,
  context,
  orcid,
  publication,
}: RequestHelpFormInput): FormData {
  const formData = new FormData();
  formData.append('message', message);

  if (intent) {
    formData.append('intent', intent);
  }

  if (context) {
    Object.entries(context).forEach(([key, value]) => {
      formData.append(key, value);
    });
  } else if (orcid) {
    formData.append('orcid', orcid);
  }

  formData.append(
    'currentPage',
    currentPage ?? `${location.pathname}${location.search}${location.hash}`,
  );

  if (publication) {
    formData.append(
      'publicationData',
      JSON.stringify({
        id: publication.id,
        title: publication.title || '',
        compliant: publication.compliant || false,
        everNonCompliant: publication.everNonCompliant || false,
        dateResolved: publication.dateResolved || '',
        pmid: publication.pmid || '',
        pmcid: publication.pmcid || '',
        journal: {
          doi: publication.journal?.doi || '',
          complianceIssueType: publication.journal?.complianceIssueType || '',
          complianceIssueStatus: publication.journal?.complianceIssueStatus || '',
        },
        preprint: {
          doi: publication.preprint?.doi || '',
          complianceIssueType: publication.preprint?.complianceIssueType || '',
          complianceIssueStatus: publication.preprint?.complianceIssueStatus || '',
        },
      }),
    );
  }

  return formData;
}
