/* eslint-disable import/no-extraneous-dependencies */
/**
 * The status describes one server's connection to the database and is shown to a system admin, so
 * no cache may keep it. React Router applies a route's `headers` export to the document response
 * and to the `.data` response of a client-side navigation alike.
 */
import { describe, expect, it } from 'vitest';
import { headers } from './route';

describe('System → Database is never cached', () => {
  it('asks for private, no-store', () => {
    const header = new Headers(
      headers({
        loaderHeaders: new Headers(),
        parentHeaders: new Headers(),
        actionHeaders: new Headers(),
        errorHeaders: undefined,
      }),
    );
    expect(header.get('Cache-Control')).toBe('private, no-store');
  });
});
