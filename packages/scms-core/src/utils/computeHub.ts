/** Values of `ComputeHub.kind`, the Prisma enum `ComputeHubKind`. */
export const COMPUTE_HUB_KIND = {
  BINDERHUB: 'BINDERHUB',
  JUPYTERHUB: 'JUPYTERHUB',
} as const;

export type ComputeHubKindValue = (typeof COMPUTE_HUB_KIND)[keyof typeof COMPUTE_HUB_KIND];

export const COMPUTE_HUB_KIND_LABEL: Record<ComputeHubKindValue, string> = {
  BINDERHUB: 'BinderHub',
  JUPYTERHUB: 'JupyterHub',
};

/** Where Binder runs when neither the site nor the project names one (thebe's default). */
export const DEFAULT_BINDER_URL = 'https://mybinder.org/';

/** A registered compute hub, as the admin pages show it. */
export type ComputeHubDTO = {
  id: string;
  kind: ComputeHubKindValue;
  url: string;
  title: string;
  description: string | null;
  icon: string | null;
  client_proxy_url: string | null;
  git_puller_target_path: string | null;
};

/** The result of checking a compute hub from SCMS. */
export type ComputeHealth = {
  kind: ComputeHubKindValue;
  url: string;
  ok: boolean;
  message: string;
  latencyMs?: number;
  /** BinderHub's own checks (`/health`), e.g. the image builder and the hub it launches on */
  checks?: { service: string; ok: boolean }[];
  versions?: Record<string, string>;
  checkedAt: string;
};
