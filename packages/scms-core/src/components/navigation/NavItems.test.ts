// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { isActive } from './NavItems.js';

describe('isActive', () => {
  const at = (pathname: string, search = '') => ({ pathname, search });

  it('is active on its page and the pages under it', () => {
    expect(isActive({ to: '/app/works' }, at('/app/works'))).toBe(true);
    expect(isActive({ to: '/app/works' }, at('/app/works/w1/details'))).toBe(true);
    expect(isActive({ to: '/app/works' }, at('/app/works-drafts'))).toBe(false);
  });

  it('with `end`, only on its own page', () => {
    expect(isActive({ to: '/app/works', end: true }, at('/app/works/'))).toBe(true);
    expect(isActive({ to: '/app/works', end: true }, at('/app/works/w1'))).toBe(false);
  });

  it("needs the item's query to match", () => {
    expect(isActive({ to: '/app/system/jobs?tab=cron' }, at('/app/system/jobs', '?tab=cron'))).toBe(
      true,
    );
    expect(isActive({ to: '/app/system/jobs?tab=cron' }, at('/app/system/jobs'))).toBe(false);
  });

  it('takes `active` when given, and never lights a link to part of a page', () => {
    expect(isActive({ to: '/elsewhere', active: true }, at('/app'))).toBe(true);
    expect(isActive({ to: '/app#help' }, at('/app'))).toBe(false);
  });

  it('never lights a link to another site', () => {
    expect(isActive({ to: 'https://example.com/app/works' }, at('/app/works'))).toBe(false);
  });
});
