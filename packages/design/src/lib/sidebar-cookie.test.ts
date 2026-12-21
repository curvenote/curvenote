import { afterEach, describe, expect, test } from 'bun:test';
import { readSidebarCookie, writeSidebarCookie } from './sidebar-cookie.js';

describe('readSidebarCookie', () => {
  test('is undefined without a cookie header', () => {
    expect(readSidebarCookie(undefined)).toBeUndefined();
    expect(readSidebarCookie(null)).toBeUndefined();
    expect(readSidebarCookie('')).toBeUndefined();
  });

  test('is undefined when the cookie is missing', () => {
    expect(readSidebarCookie('theme=dark; session=abc')).toBeUndefined();
  });

  test('reads an open sidebar', () => {
    expect(readSidebarCookie('theme=dark; sidebar_state=true')).toBe(true);
  });

  test('reads a collapsed sidebar', () => {
    expect(readSidebarCookie('sidebar_state=false; theme=dark')).toBe(false);
  });

  test('is undefined for a value other than true or false', () => {
    expect(readSidebarCookie('sidebar_state=open')).toBeUndefined();
  });

  test('is undefined for a value that holds another equals sign', () => {
    expect(readSidebarCookie('sidebar_state=true=foo')).toBeUndefined();
  });

  test('skips a part without an equals sign', () => {
    expect(readSidebarCookie('sidebar_statex; sidebar_state=true')).toBe(true);
  });

  test("reads only the named panel's cookie", () => {
    expect(readSidebarCookie('sidebar_site_state=false')).toBeUndefined();
    expect(readSidebarCookie('sidebar_site_state=false', 'sidebar_site_state')).toBe(false);
  });

  test('ignores a cookie whose name only ends with the name', () => {
    expect(readSidebarCookie('xsidebar_state=false')).toBeUndefined();
  });
});

describe('writeSidebarCookie', () => {
  const original = globalThis.document;
  afterEach(() => {
    globalThis.document = original;
  });

  test('writes a cookie the reader reads back, for the whole site, for a week', () => {
    const fake = { cookie: '' };
    globalThis.document = fake as unknown as Document;
    writeSidebarCookie('sidebar_site_state', false);
    expect(fake.cookie).toBe('sidebar_site_state=false; path=/; max-age=604800');
    expect(readSidebarCookie(fake.cookie, 'sidebar_site_state')).toBe(false);
  });
});
