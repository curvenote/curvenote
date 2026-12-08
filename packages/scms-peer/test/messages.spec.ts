import { describe, expect, test } from 'bun:test';
import {
  isMessageType,
  messageDataIssues,
  messageDetail,
  parseStatusMessage,
  type StatusMessage,
} from '../src/messages.js';

const base: StatusMessage = {
  id: 'msg_1',
  type: 'received',
  seq: 1,
  sentAt: '2026-11-10T10:00:00Z',
  aRef: 'sub_123',
  bId: 'b_1',
  version: 1,
  data: {},
};

describe('parseStatusMessage', () => {
  test('parses a valid posted message', () => {
    const r = parseStatusMessage({
      ...base,
      id: 'msg_4',
      type: 'posted',
      seq: 4,
      data: { doi: '10.5555/example.123', url: 'https://b.example/p/123' },
    });
    expect(r.ok).toBe(true);
  });

  test('keeps an unknown type, so the receiver of it can flag it', () => {
    const r = parseStatusMessage({ ...base, type: 'on_hold' });
    expect(r.ok).toBe(true);
    expect(isMessageType('on_hold')).toBe(false);
    expect(isMessageType('posted')).toBe(true);
  });

  test('refuses a message with no seq', () => {
    const { seq: _seq, ...withoutSeq } = base;
    expect(parseStatusMessage(withoutSeq)).toEqual({
      ok: false,
      issues: ['seq must be a positive integer'],
    });
  });
});

describe('messageDataIssues', () => {
  test('data rules per type', () => {
    expect(messageDataIssues('posted', { doi: '10.5555/x' })).toEqual(['posted needs url']);
    expect(messageDataIssues('changes_requested', {})).toEqual(['changes_requested needs notes']);
    expect(messageDataIssues('rejected', {})).toEqual(['rejected needs reason']);
    expect(messageDataIssues('error', { code: 'file_fetch_failed' })).toEqual([
      'error needs message',
    ]);
    expect(messageDataIssues('accepted', {})).toEqual([]);
  });
});

describe('messageDetail', () => {
  test('detail text', () => {
    expect(
      messageDetail({
        ...base,
        type: 'changes_requested',
        data: { notes: 'Add a data statement' },
      }),
    ).toBe('Add a data statement');
    expect(
      messageDetail({
        ...base,
        type: 'posted',
        data: { doi: '10.5555/x', url: 'https://b.example/p/1' },
      }),
    ).toBe('10.5555/x https://b.example/p/1');
    expect(messageDetail({ ...base, type: 'accepted', data: {} })).toBeNull();
  });
});
