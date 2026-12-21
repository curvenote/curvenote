import type { ClientDeploymentBranding } from '../../providers/DeploymentProvider.js';
import type { ClientExtension, ExtensionSignInDesign } from './types.js';

/** The base's own sign-in, black and white, with nothing a deployment has to set. */
export const CORE_SIGN_IN_DESIGN = 'core';
/** The sign-in before designs: the deployment's logo and title over the form, its splash beside it. */
export const CLASSIC_SIGN_IN_DESIGN = 'classic';
/** The designs the base draws itself, without any extension. */
export const BASE_SIGN_IN_DESIGNS = [CORE_SIGN_IN_DESIGN, CLASSIC_SIGN_IN_DESIGN] as const;
/** What a deployment gets when an extension supplies designs and the config names none. */
export const DEFAULT_EXTENSION_SIGN_IN_DESIGN = 'basic';

export type SignInDesignChoice = {
  /** The design to show. */
  id: string;
  /** The extension that supplies it; unset for a base design. */
  extensionId?: string;
  /** The design the config names when nobody supplies it, so the caller can warn. */
  missing?: string;
};

/**
 * An extension's designs. A hook that throws supplies none, so one broken extension can't take
 * the sign-in page down for everyone; the page falls back as if the design were missing.
 */
function designsOf(ext: Pick<ClientExtension, 'id' | 'getSignInDesigns'>): ExtensionSignInDesign[] {
  try {
    return ext.getSignInDesigns?.() ?? [];
  } catch (error) {
    console.error(`Extension "${ext.id}" failed to supply sign-in designs`, error);
    return [];
  }
}

type RegisteredSignInDesign = { extensionId: string; design: ExtensionSignInDesign };

/** Every design the enabled extensions supply, in extension order. */
export function getExtensionSignInDesigns(
  extensions: Pick<ClientExtension, 'id' | 'getSignInDesigns'>[],
  enabledExtensionIds: Iterable<string>,
): RegisteredSignInDesign[] {
  const enabled = new Set(enabledExtensionIds);
  return extensions
    .filter((ext) => enabled.has(ext.id))
    .flatMap((ext) => designsOf(ext).map((design) => ({ extensionId: ext.id, design })));
}

/**
 * Which design `/login` shows. A base design named in the config always wins. Otherwise the first
 * enabled extension that supplies the named design draws it. With no design named, a deployment
 * whose extensions supply designs gets `basic` when one of them has it; everything else gets
 * Core. A named design that nobody supplies falls back the same way and is reported in
 * `missing`.
 */
export function resolveSignInDesign(
  extensions: Pick<ClientExtension, 'id' | 'getSignInDesigns'>[],
  enabledExtensionIds: Iterable<string>,
  requested?: string,
): SignInDesignChoice {
  const wanted = requested?.trim() || undefined;
  if (wanted && (BASE_SIGN_IN_DESIGNS as readonly string[]).includes(wanted)) {
    return { id: wanted };
  }
  const available = getExtensionSignInDesigns(extensions, enabledExtensionIds);
  const pick = (id: string) => available.find(({ design }) => design.id === id);
  const named = wanted ? pick(wanted) : undefined;
  if (named) return { id: named.design.id, extensionId: named.extensionId };
  const fallback = pick(DEFAULT_EXTENSION_SIGN_IN_DESIGN);
  const choice: SignInDesignChoice = fallback
    ? { id: fallback.design.id, extensionId: fallback.extensionId }
    : { id: CORE_SIGN_IN_DESIGN };
  if (wanted) choice.missing = wanted;
  return choice;
}

/** The component for a choice from `resolveSignInDesign`; undefined for a base design. */
export function findSignInDesign(
  extensions: Pick<ClientExtension, 'id' | 'getSignInDesigns'>[],
  choice: Pick<SignInDesignChoice, 'id' | 'extensionId'>,
): ExtensionSignInDesign | undefined {
  if (!choice.extensionId) return undefined;
  const ext = extensions.find((e) => e.id === choice.extensionId);
  return ext ? designsOf(ext).find((design) => design.id === choice.id) : undefined;
}

const CURVENOTE_LEGAL_URL = 'https://curvenote.com/legal';

export type SignInLegalLinks = { termsUrl: string; privacyUrl: string; ownLegal: boolean };

/**
 * The terms and privacy links a design shows under the form: the deployment's own when set,
 * Curvenote's legal page otherwise. A blank value counts as unset.
 */
export function signInLegalLinks(signIn: ClientDeploymentBranding['signIn']): SignInLegalLinks {
  const ownTerms = signIn?.termsUrl?.trim();
  const ownPrivacy = signIn?.privacyUrl?.trim();
  return {
    termsUrl: ownTerms || CURVENOTE_LEGAL_URL,
    privacyUrl: ownPrivacy || CURVENOTE_LEGAL_URL,
    ownLegal: Boolean(ownTerms || ownPrivacy),
  };
}
