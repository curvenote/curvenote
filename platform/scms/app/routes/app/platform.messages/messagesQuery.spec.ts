// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { messageFacetOptions, parseMessagesQuery } from './messagesQuery';

function parse(search: string) {
  return parseMessagesQuery(new URLSearchParams(search));
}

describe('parseMessagesQuery', () => {
  test('defaults to the newest 25 messages with no filters', () => {
    expect(parse('')).toEqual({
      page: 1,
      perPage: 25,
      q: undefined,
      statuses: [],
      types: [],
      modules: [],
      from: undefined,
      to: undefined,
      sort: 'newest',
    });
  });

  test('reads the multi-select filters as lists', () => {
    expect(parse('statuses=ERROR,PARTIAL&types=inbound_email&modules=DEPOSIT')).toMatchObject({
      statuses: ['ERROR', 'PARTIAL'],
      types: ['inbound_email'],
      modules: ['DEPOSIT'],
    });
  });

  test('reads search, a date window, sort and paging', () => {
    expect(
      parse('q=manuscript&from=2026-10-01&to=2026-10-14&sort=oldest&page=3&perPage=50'),
    ).toMatchObject({
      q: 'manuscript',
      from: '2026-10-01',
      to: '2026-10-14',
      sort: 'oldest',
      page: 3,
      perPage: 50,
    });
  });

  test('ignores values it cannot use instead of failing the page', () => {
    expect(parse('q=ab&from=2026-02-30&sort=subject&page=-1&perPage=7')).toMatchObject({
      q: undefined,
      from: undefined,
      sort: 'newest',
      page: 1,
      perPage: 25,
    });
  });
});

describe('messageFacetOptions', () => {
  test('offers each value in order, named as stored', () => {
    expect(messageFacetOptions({ SUCCESS: 4, ERROR: 1 })).toEqual([
      { id: 'ERROR', name: 'ERROR' },
      { id: 'SUCCESS', name: 'SUCCESS' },
    ]);
  });
});
