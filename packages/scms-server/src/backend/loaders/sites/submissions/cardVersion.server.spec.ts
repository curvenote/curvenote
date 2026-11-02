// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { UNFINISHED_VERSION_STATUSES } from '@curvenote/scms-core/server';
import { cardVersionOrderSql, LISTING_CARD_STATUSES } from './cardVersion.server.js';

describe('cardVersionOrderSql', () => {
  test('ranks unfinished versions last, then card statuses first, then the newest', () => {
    const order = cardVersionOrderSql('sv');
    expect(order.sql).toBe(
      '(sv.status NOT IN (?,?)) DESC, (sv.status IN (?,?,?)) DESC, sv.date_created DESC',
    );
    expect(order.values).toEqual([...UNFINISHED_VERSION_STATUSES, ...LISTING_CARD_STATUSES]);
  });
});
