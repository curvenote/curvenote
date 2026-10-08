import { crossrefCredentialsFromConfig } from '../crossref/client.server.js';
import type { CrossrefCredentials } from '../crossref/client.server.js';
import { doiServiceFromConfig } from '../doiService/config.server.js';

export function registrationCredentialsFromConfig(config: AppConfig): CrossrefCredentials {
  const creds = crossrefCredentialsFromConfig(config);
  doiServiceFromConfig(config);
  return creds;
}

export function hasCrossrefBlock(sites: { crossref?: unknown } | undefined): boolean {
  return Boolean(sites?.crossref);
}
