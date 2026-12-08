/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import type { PeerIntegration } from '@curvenote/scms-peer';
import type { PeerDTO } from '@curvenote/scms-server';
import { groupPartners } from './groupPartners.js';

function peer(id: string, origin: string, integration: PeerIntegration): PeerDTO {
  return { id, origin, integration, status: 'INACTIVE', date_created: '2026-11-17T09:00:00.000Z' };
}

function idsOf(partner: ReturnType<typeof groupPartners>[number]) {
  return partner.peers.map((row) => row.id);
}

describe('groupPartners', () => {
  it('puts both directions of one origin in one partner, ours to them first', () => {
    const partners = groupPartners([
      peer('in', 'https://receiver.example', 'submission-sender'),
      peer('out', 'https://receiver.example', 'submission-receiver'),
    ]);
    expect(partners).toHaveLength(1);
    expect(partners[0].host).toBe('receiver.example');
    expect(idsOf(partners[0])).toEqual(['out', 'in']);
  });

  it('shows only the directions that were added', () => {
    const [partner] = groupPartners([peer('in', 'https://sender.example', 'submission-sender')]);
    expect(idsOf(partner)).toEqual(['in']);
  });

  it('keeps partners in the order their first row was added', () => {
    const partners = groupPartners([
      peer('a', 'https://b.example', 'submission-receiver'),
      peer('b', 'https://a.example', 'submission-receiver'),
      peer('c', 'https://b.example', 'submission-sender'),
    ]);
    expect(partners.map((partner) => partner.host)).toEqual(['b.example', 'a.example']);
  });
});
