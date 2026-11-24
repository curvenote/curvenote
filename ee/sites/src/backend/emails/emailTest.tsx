import { lazy, Suspense } from 'react';
import type { DefaultEmailProps, ExtensionEmailTemplate } from '@curvenote/scms-core';
import type { FailedDoiEmailFields, RegisteredDoiEmailFields } from './DoiEmailExample.js';
import { DOI_REGISTERED_EMAIL, DOI_REGISTRATION_FAILED_EMAIL } from './types.js';

type TemplateFields = NonNullable<ExtensionEmailTemplate['templateInfo']>['fields'];

async function loadFailedExample() {
  const module = await import('./DoiEmailExample.js');
  return { default: module.FailedDoiEmailExample };
}

async function loadRegisteredExample() {
  const module = await import('./DoiEmailExample.js');
  return { default: module.RegisteredDoiEmailExample };
}

// Loaded on the first preview: the client entry lists these, and it must not load react-email.
const FailedExample = lazy(loadFailedExample);
const RegisteredExample = lazy(loadRegisteredExample);

function FailedDoiEmailTemplate(props: FailedDoiEmailFields & DefaultEmailProps) {
  return (
    <Suspense>
      <FailedExample {...props} />
    </Suspense>
  );
}

function RegisteredDoiEmailTemplate(props: RegisteredDoiEmailFields & DefaultEmailProps) {
  return (
    <Suspense>
      <RegisteredExample {...props} />
    </Suspense>
  );
}

const SUBMISSION_FIELDS: TemplateFields = [
  { name: 'submissionTitle', label: 'Submission Title', type: 'text', example: 'Draft note 12' },
  { name: 'siteTitle', label: 'Site Title', type: 'text', example: 'Curve Space' },
  { name: 'doi', label: 'DOI', type: 'text', example: '10.62329/abcd1234' },
  {
    name: 'submissionUrl',
    label: 'Submission URL',
    type: 'url',
    example: '/app/sites/curve-space/submissions/submission-id',
  },
];

export function getEmailTemplates(): ExtensionEmailTemplate[] {
  return [
    {
      eventType: DOI_REGISTRATION_FAILED_EMAIL,
      component: FailedDoiEmailTemplate,
      props: {},
      templateInfo: {
        name: 'DOI Registration Unsuccessful',
        description:
          'Email sent to the admin who started a DOI registration that did not finish. Each failure code has its own text; any other failure is quoted as the message Crossref sent.',
        exampleSubject: 'DOI not registered: Draft note 12',
        fields: [
          ...SUBMISSION_FIELDS,
          {
            name: 'doiSettingsUrl',
            label: 'DOI Settings URL',
            type: 'url',
            example: '/app/sites/curve-space/doi',
          },
          {
            name: 'error',
            label: 'Failure code (such as site_not_active), or the message Crossref sent',
            type: 'text',
            example: 'crossref_rejected',
          },
          {
            name: 'startedAt',
            label: 'Started (ISO date)',
            type: 'text',
            example: '2026-11-17T09:12:00.000Z',
          },
        ],
      },
    },
    {
      eventType: DOI_REGISTERED_EMAIL,
      component: RegisteredDoiEmailTemplate,
      props: {},
      templateInfo: {
        name: 'DOI Registered',
        description:
          'Email sent to the admin who started a DOI registration when Crossref registers the DOI, with the warning Crossref sent when there is one.',
        exampleSubject: 'DOI registered: Draft note 12',
        fields: [
          ...SUBMISSION_FIELDS,
          {
            name: 'registeredAt',
            label: 'Registered (ISO date)',
            type: 'text',
            example: '2026-11-17T09:14:00.000Z',
          },
          {
            name: 'warning',
            label: 'Crossref Warning',
            type: 'textarea',
            optional: true,
            example: 'Author name missing for contributor 2',
          },
        ],
      },
    },
  ];
}
