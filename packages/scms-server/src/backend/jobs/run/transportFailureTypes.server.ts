export type TransportFailureReason =
  'transport_exhausted' | 'invalid_handshake' | 'invalid_stamp' | 'unknown_job_type';

export type HandleTransportFailureParams = {
  reason: TransportFailureReason | 'domain_failed' | 'stale_running';
  /** `reaper`: the stale job reaper failed a RUNNING job with no update past its threshold. */
  source: 'dead_letter' | 'on_failure_fallback' | 'reaper';
  last_error?: string;
};
