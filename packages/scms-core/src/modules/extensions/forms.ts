import type { FormTemplate, FormTemplateRegistration } from '../../forms/schema.js';
import type { ClientExtension, ServerExtension } from './types.js';
import { getExtensionConfig } from './utils.js';

type EnabledRegistration = {
  extensionId: string;
  registration: FormTemplateRegistration;
  operatedSites: string[];
};

function enabledRegistrations(
  appConfig: AppConfig,
  extensions: Array<ClientExtension & Pick<ServerExtension, 'getOperatedSites'>>,
): EnabledRegistration[] {
  return extensions.flatMap((extension) => {
    if (!getExtensionConfig(appConfig, extension.id) || !extension.getFormTemplates) {
      return [];
    }
    return [
      {
        extensionId: extension.id,
        registration: extension.getFormTemplates(),
        operatedSites: extension.getOperatedSites?.() ?? [],
      },
    ];
  });
}

export function getFormTemplate(
  appConfig: AppConfig,
  extensions: ClientExtension[],
  id: string,
): FormTemplate | undefined {
  return enabledRegistrations(appConfig, extensions)
    .flatMap(({ registration }) => registration.templates)
    .find((template) => template.id === id);
}

function declaredDefault({ extensionId, registration }: EnabledRegistration) {
  if (!registration.defaultTemplate) {
    return [];
  }
  const template = registration.templates.find(({ id }) => id === registration.defaultTemplate);
  if (!template) {
    throw new Error(
      `Extension ${extensionId} declares ${registration.defaultTemplate} as its default form template but does not register it`,
    );
  }
  return [{ extensionId, template }];
}

function onlyDefault(registrations: EnabledRegistration[]): FormTemplate | undefined {
  const defaults = registrations.flatMap(declaredDefault);
  if (defaults.length > 1) {
    const ids = defaults.map(({ extensionId }) => extensionId).join(' and ');
    throw new Error(`Extensions ${ids} both declare a default form template`);
  }
  return defaults[0]?.template;
}

export function getSiteFormTemplate(
  appConfig: AppConfig,
  extensions: ServerExtension[],
  siteName: string,
): FormTemplate | undefined {
  const registrations = enabledRegistrations(appConfig, extensions);
  const operators = registrations.filter(({ operatedSites }) => operatedSites.includes(siteName));
  return (
    onlyDefault(operators) ??
    onlyDefault(registrations.filter(({ operatedSites }) => operatedSites.length === 0))
  );
}
