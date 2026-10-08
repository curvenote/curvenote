import type { Context, ExtensionAdminActionHandler } from '@curvenote/scms-core';
import { checkDoiService } from '../backend/doiService/client.server.js';
import { doiServiceFromConfig } from '../backend/doiService/config.server.js';
import { DOI_SERVICE_TEST_INTENT, type DoiServiceTestResult } from './doiServiceAdmin.js';

async function testDoiServiceConnection(ctx: Context): Promise<DoiServiceTestResult> {
  let service;
  try {
    service = doiServiceFromConfig(ctx.$config);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { error: { type: 'general', message } };
  }
  const check = await checkDoiService(service);
  if (check.state === 'failed') {
    return { error: { type: 'general', message: check.reason } };
  }
  return { success: true, origin: service.origin };
}

export function getExtensionAdminActionHandlers(): ExtensionAdminActionHandler[] {
  return [{ name: DOI_SERVICE_TEST_INTENT, handler: testDoiServiceConnection }];
}
