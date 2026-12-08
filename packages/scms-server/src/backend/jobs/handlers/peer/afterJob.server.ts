import { schedulePeerDelivery } from './schedule.server.js';

export async function scheduleDeliveryAfterJob(): Promise<void> {
  try {
    await schedulePeerDelivery(Date.now());
  } catch (error) {
    console.error('[peer] could not schedule the delivery of status messages', { error });
  }
}
