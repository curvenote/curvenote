import type { Detail } from '@curvenote/email';
import type { SummaryLink } from '../registration/failure.js';

export const DOI_REGISTRATION_FAILED_EMAIL = 'DOI_REGISTRATION_FAILED';
export const DOI_REGISTERED_EMAIL = 'DOI_REGISTRATION_COMPLETED';

export type EmailStrong = { strong: string };
export type EmailPart = string | SummaryLink | EmailStrong;

export type DoiEmailProps = {
  preview: string;
  heading: string;
  paragraphs: EmailPart[][];
  quote?: string;
  details: Detail[];
  button: { label: string; href: string };
  reason: string;
};
