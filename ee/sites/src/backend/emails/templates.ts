import type { ExtensionEmailTemplate } from '@curvenote/scms-core';
import { DoiEmail } from './DoiEmail.js';
import { DOI_REGISTERED_EMAIL, DOI_REGISTRATION_FAILED_EMAIL } from './types.js';

export function doiEmailTemplates(): ExtensionEmailTemplate[] {
  return [
    { eventType: DOI_REGISTRATION_FAILED_EMAIL, component: DoiEmail, props: {} },
    { eventType: DOI_REGISTERED_EMAIL, component: DoiEmail, props: {} },
  ];
}
