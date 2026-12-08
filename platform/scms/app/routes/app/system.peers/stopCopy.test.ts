/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { stopCopy } from './stopCopy';

describe('stopCopy', () => {
  it.each([
    ['submission-sender', 'Stop receiving', 'Stop receiving submissions from sender.example?'],
    ['submission-receiver', 'Stop sending', 'Stop sending submissions to sender.example?'],
  ] as const)('a %s row stops with the verb that added it', (integration, action, title) => {
    const copy = stopCopy({ integration, host: 'sender.example', canDeactivate: false });
    expect(copy).toMatchObject({ action, title });
  });

  it('says what is refused and what stays', () => {
    const copy = stopCopy({
      integration: 'submission-sender',
      host: 'sender.example',
      canDeactivate: false,
    });
    expect(copy.description).toBe(
      'This SCMS will refuse new submissions and status checks from sender.example. Submissions already here stay as they are.',
    );
  });

  it('points to Deactivate only on an active row', () => {
    const active = stopCopy({
      integration: 'submission-receiver',
      host: 'receiver.example',
      canDeactivate: true,
    });
    const inactive = stopCopy({
      integration: 'submission-receiver',
      host: 'receiver.example',
      canDeactivate: false,
    });
    expect(active.description).toContain('To stop for a while, deactivate it instead.');
    expect(inactive.description).not.toContain('deactivate');
  });
});
