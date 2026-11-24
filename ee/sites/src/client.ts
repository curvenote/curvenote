/**
 * Client-safe exports for the Sites extension.
 */

import type {
  ClientExtension,
  ExtensionAnalyticsEvents,
  FormTemplateRegistration,
} from '@curvenote/scms-core';
import { SiteTrackEvent, SiteTrackEventDescriptions } from './analytics/events.js';
import { registerNavigation } from './navigation.js';
import { getIcons } from './icons.js';
import ExtensionAdminCard from './ExtensionAdminCard.js';
import { curvenoteArticleTemplate } from './forms/curvenote-article.generated.js';
import { getEmailTemplates } from './backend/emails/emailTest.js';

export const id = 'sites';
export const name = 'Sites';
export const description = 'Site management UI';

function getAnalyticsEvents(): ExtensionAnalyticsEvents {
  return {
    events: SiteTrackEvent,
    descriptions: SiteTrackEventDescriptions,
  };
}

function getFormTemplates(): FormTemplateRegistration {
  return {
    templates: [curvenoteArticleTemplate],
    defaultTemplate: curvenoteArticleTemplate.id,
  };
}

function getExtensionAdminCard() {
  return ExtensionAdminCard;
}

export const extension: ClientExtension = {
  id,
  name,
  description,
  getAnalyticsEvents,
  getEmailTemplates,
  getFormTemplates,
  getIcons,
  getExtensionAdminCard,
  registerNavigation,
} as const;
