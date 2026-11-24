import type { ComputeSettings } from './compute.js';
import { isComputeOn } from './compute.js';

export const FLAG_KEYS = [
  'notebookCompute',
  'figureCompute',
  'launchBinder',
  'mecaBundle',
  'openInServerRoot',
] as const;
export type FlagKey = (typeof FLAG_KEYS)[number];

export const FLAGS: Record<FlagKey, { label: string; hint: string }> = {
  notebookCompute: {
    label: 'Run notebooks',
    hint: 'Readers can run a notebook’s cells from its toolbar.',
  },
  figureCompute: {
    label: 'Run figures',
    hint: 'Readers can rerun the code behind a figure, and interact with it.',
  },
  launchBinder: {
    label: 'Open in Jupyter',
    hint: 'Readers can open the submission’s notebooks in a full Jupyter session.',
  },
  mecaBundle: {
    label: 'Enforce MECA bundles only',
    hint: 'The compute environment is built from the submission’s MECA bundle, instead of a GitHub repository. Compute will not be enabled on submissions that do not include a MECA bundle.',
  },
  openInServerRoot: {
    label: 'Open at the server root',
    hint: 'Open Jupyter at the top of the server’s files rather than at the notebook.',
  },
};

/**
 * Which server a site or kind uses: a registered hub's id, or one of these. `none` is the site
 * using no hub (each article's own Binder settings), `inherit` a kind using the site's, and `keep`
 * a server in the theme config that was never registered, kept as it is until it is replaced.
 */
export const HUB_NONE = 'none';
export const HUB_INHERIT = 'inherit';
export const HUB_KEEP = 'keep';

// ---- site-wide ---------------------------------------------------------------------------------

export type SiteForm = {
  on: boolean;
  /** A hub id, `none` or `keep` */
  hub: string;
  flags: Record<FlagKey, boolean>;
};

export function siteFormFrom(settings: ComputeSettings, hub: string): SiteForm {
  return {
    on: isComputeOn(settings),
    hub,
    flags: Object.fromEntries(FLAG_KEYS.map((key) => [key, settings[key] === true])) as Record<
      FlagKey,
      boolean
    >,
  };
}

/**
 * The settings to save, without the server, which is saved as the hub. `enable` is only written
 * when it has to be: a site whose compute is on without `enable` keeps it unset, and one with no
 * settings at all stays that way while off.
 */
export function siteSettingsFrom(form: SiteForm, saved: ComputeSettings): ComputeSettings {
  let enable: boolean | undefined;
  if (form.on) enable = saved.enable === undefined && isComputeOn(saved) ? undefined : true;
  else enable = saved.enable === undefined && !isComputeOn(saved) ? undefined : false;
  return { enable, ...form.flags };
}

// ---- per kind ----------------------------------------------------------------------------------

export type Choice = 'inherit' | 'on' | 'off';

export type KindForm = {
  enable: Choice;
  /** A hub id, `inherit` or `keep` */
  hub: string;
  flags: Record<FlagKey, Choice>;
};

function choiceFrom(value: boolean | undefined): Choice {
  if (value === undefined) return 'inherit';
  return value ? 'on' : 'off';
}

function valueFrom(choice: Choice): boolean | undefined {
  if (choice === 'inherit') return undefined;
  return choice === 'on';
}

export function kindFormFrom(overrides: ComputeSettings, hub: string): KindForm {
  return {
    enable: choiceFrom(overrides.enable),
    hub,
    flags: Object.fromEntries(FLAG_KEYS.map((key) => [key, choiceFrom(overrides[key])])) as Record<
      FlagKey,
      Choice
    >,
  };
}

/** The kind's overrides to save, without the server, which is saved as the hub. */
export function kindOverridesFrom(form: KindForm): ComputeSettings {
  const overrides: ComputeSettings = { enable: valueFrom(form.enable) };
  for (const key of FLAG_KEYS) overrides[key] = valueFrom(form.flags[key]);
  return Object.fromEntries(
    Object.entries(overrides).filter(([, value]) => value !== undefined),
  ) as ComputeSettings;
}
