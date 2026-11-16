// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { fakeFetch } from '../doi/testing.js';
import { addDoiRecord, checkDoiService } from './client.server.js';

const service = { url: 'https://doi.example.com', token: 'tok', origin: 'scms.example.com' };
const record = { doi: '10.62329/abcd1234', url: 'https://site.example.com/articles/w-1' };

describe('addDoiRecord', () => {
  it('posts doi, url and origin with the token and answers added on 201', async () => {
    const fetch = fakeFetch({ status: 201, body: '{}' });
    expect(await addDoiRecord(service, record, { fetch })).toEqual({ state: 'added' });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://doi.example.com/v1/dois');
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(init?.body as string)).toEqual({ ...record, origin: 'scms.example.com' });
    expect(init?.redirect).toBe('manual');
  });

  it('answers exists with the current target on 409', async () => {
    const body = JSON.stringify({
      status: 409,
      message: 'DOI exists',
      record: { doi: '10.62329/ABCD1234', url: 'https://other.example.com/x' },
    });
    const fetch = fakeFetch({ status: 409, body });
    expect(await addDoiRecord(service, record, { fetch })).toEqual({
      state: 'exists',
      url: 'https://other.example.com/x',
    });
  });

  it.each([
    [302, 'DOI service redirected (302)'],
    [401, 'DOI service refused the token (401)'],
    [403, 'DOI service refused the token (403)'],
    [429, 'DOI service answered 429'],
    [500, 'DOI service answered 500'],
    [503, 'DOI service answered 503'],
  ])('answers retry on a %s, which is put right outside the SCMS', async (status, reason) => {
    const fetch = fakeFetch({ status, body: 'nope' });
    expect(await addDoiRecord(service, record, { fetch })).toEqual({ state: 'retry', reason });
  });

  it('answers retry without the token when no answer arrives', async () => {
    const timeout = Object.assign(new Error('tok leaked?'), { name: 'TimeoutError' });
    const fetch = fakeFetch(timeout);
    expect(await addDoiRecord(service, record, { fetch })).toEqual({
      state: 'retry',
      reason: 'DOI service request failed: TimeoutError',
    });
  });

  it("names the network failure's system code when the host can't be reached", async () => {
    const cause = { code: 'ENOTFOUND' };
    const fetch = fakeFetch(new TypeError('fetch failed', { cause }));
    expect(await addDoiRecord(service, record, { fetch })).toEqual({
      state: 'retry',
      reason: 'DOI service request failed: TypeError (ENOTFOUND)',
    });
  });

  it.each([400, 404])('answers rejected on a %s', async (status) => {
    const fetch = fakeFetch({ status, body: 'nope' });
    expect(await addDoiRecord(service, record, { fetch })).toEqual({
      state: 'rejected',
      reason: `DOI service answered ${status}`,
    });
  });

  it('answers rejected on a 409 without the existing record', async () => {
    const fetch = fakeFetch({ status: 409, body: 'nope' });
    expect(await addDoiRecord(service, record, { fetch })).toEqual({
      state: 'rejected',
      reason: 'DOI service answered 409 without the existing record',
    });
  });
});

describe('checkDoiService', () => {
  it('lists one record with the token and answers ok on 200', async () => {
    const fetch = fakeFetch({ status: 200, body: '{"items":[]}' });
    expect(await checkDoiService(service, { fetch })).toEqual({ state: 'ok' });
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe('https://doi.example.com/v1/dois?limit=1');
    expect(init?.method).toBe('GET');
    expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(init?.redirect).toBe('manual');
  });

  it('fails on a redirect, which a login page in front of the service answers', async () => {
    const fetch = fakeFetch({ status: 302, body: '' });
    expect(await checkDoiService(service, { fetch })).toEqual({
      state: 'failed',
      reason: 'DOI service redirected (302)',
    });
  });

  it.each([401, 403])('says the token was refused on a %s', async (status) => {
    const fetch = fakeFetch({ status, body: 'nope' });
    expect(await checkDoiService(service, { fetch })).toEqual({
      state: 'failed',
      reason: `DOI service refused the token (${status})`,
    });
  });

  it.each([404, 500, 503])('names the status on a %s', async (status) => {
    const fetch = fakeFetch({ status, body: 'nope' });
    expect(await checkDoiService(service, { fetch })).toEqual({
      state: 'failed',
      reason: `DOI service answered ${status}`,
    });
  });

  it('names the error without the token when no answer arrives', async () => {
    const timeout = Object.assign(new Error('tok leaked?'), { name: 'TimeoutError' });
    const fetch = fakeFetch(timeout);
    expect(await checkDoiService(service, { fetch })).toEqual({
      state: 'failed',
      reason: 'DOI service request failed: TimeoutError',
    });
  });
});
