/**
 * Client-facing relay API contract types (HTTP request/response shapes).
 *
 * These are standard across plugins; plugin-specific options belong under `metadata`.
 */

/** Mirrors @curvenote/check-plugin-types PluginStatus — kept local to avoid circular package deps */
export type PluginStatus = 'submitted' | 'processing' | 'completed' | 'failed' | 'error';

/**
 * Standard upload request body sent by clients to checks-relay (wire shape).
 * Service instance is selected by the URL path, not the body.
 */
export interface RelayUploadRequestBodyWire {
  client_id: string;
  files: Array<{ url: string; filename: string }>;
  /** Omit when polling the status route instead of receiving notifies. */
  notify_url?: string;
  /** Plugin-specific options; validated/interpreted by the plugin. */
  metadata?: Record<string, unknown>;
}

/** List item (GET /api/v1/services). */
export interface ServiceListItem {
  name: string;
  title: string;
  description: string;
  version: string;
  logo: string;
  metadata: Record<string, unknown>;
}

/** Service detail (GET /api/v1/services/:name) — same wire shape as {@link ServiceListItem}. */
export type ServiceDetailResponse = ServiceListItem;

/** Response after a successful upload (`POST …/upload`). */
export interface CheckResponse {
  externalId: string;
  clientId: string;
  serviceName: string;
  status: PluginStatus;
}

export interface CheckStatusResponse {
  externalId: string;
  clientId: string;
  serviceName: string;
  status: PluginStatus;
  result: Record<string, unknown> | null;
}
