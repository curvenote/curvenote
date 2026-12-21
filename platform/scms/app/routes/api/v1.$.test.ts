// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect, vi } from 'vitest';

const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

const { loader, action } = await import('./v1.$');

async function caught(fn: () => Promise<unknown>): Promise<Response> {
  try {
    await fn();
  } catch (response) {
    return response as Response;
  }
  throw new Error('expected a thrown Response');
}

describe('/v1/* catch-all', () => {
  const request = new Request('https://scms.example.com/v1/does-not-exist?secret=1', {
    method: 'DELETE',
  });

  it('answers a JSON 404 that does not reflect the request URL', async () => {
    const response = await caught(() =>
      action({ request, params: { '*': 'does-not-exist' } } as never),
    );
    expect(response.status).toBe(404);
    expect(response.headers.get('Content-Type')).toBe('application/json');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    const body = await response.text();
    expect(body).not.toContain('does-not-exist');
    expect(body).not.toContain('secret=1');
    // The request still lands in the server log
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('/v1/does-not-exist'));
  });

  it('does the same for the loader', async () => {
    const response = await caught(() =>
      loader({ request, params: { '*': 'does-not-exist' } } as never),
    );
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('does-not-exist');
  });
});
