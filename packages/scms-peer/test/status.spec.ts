import { expect, test } from 'bun:test';
import { parseStatusQuery, parseStatusReply } from '../src/status.js';

const message = {
  id: 'msg_1',
  type: 'accepted',
  seq: 3,
  sentAt: '2026-11-10T10:00:00.000Z',
  aRef: 'sub_123',
  bId: 'b_1',
  version: 1,
  data: {},
};

test('a status query names the submission and its version', () => {
  const r = parseStatusQuery({ aRef: 'sub_123', version: 0 });
  expect(r).toEqual({ ok: false, issues: ['version must be a positive integer'] });
});

test('a status reply lists the version messages', () => {
  const r = parseStatusReply({ messages: [message] });
  expect(r).toEqual({ ok: true, value: { messages: [message] } });
});

test('a status reply with a message missing its seq is refused', () => {
  const { seq: _seq, ...withoutSeq } = message;
  const r = parseStatusReply({ messages: [withoutSeq] });
  expect(r).toEqual({ ok: false, issues: ['seq must be a positive integer'] });
});
