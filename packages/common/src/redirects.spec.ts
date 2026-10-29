// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import {
  isReservedPath,
  matchNotFoundRedirect,
  matchPattern,
  matchRedirect,
  resolveTarget,
} from './redirects.js';
import type { ThemeRedirectsConfig } from './types/redirects.js';

const ORIGIN = 'https://journal.example.com';

function url(path: string): URL {
  return new URL(path, ORIGIN);
}

describe('matchPattern', () => {
  it('matches a literal path', () => {
    expect(matchPattern('/about', '/about')).toEqual({});
    expect(matchPattern('/about', '/submit')).toBeNull();
  });

  it('ignores a trailing slash on either side', () => {
    expect(matchPattern('/about/', '/about')).toEqual({});
    expect(matchPattern('/about', '/about/')).toEqual({});
  });

  it('matches case-insensitively but preserves the case of bindings', () => {
    expect(matchPattern('/tags/:tag', '/Tags/MyTag')).toEqual({ tag: 'MyTag' });
  });

  it('binds a single segment to a named parameter', () => {
    expect(matchPattern('/tags/:tag', '/tags/geology')).toEqual({ tag: 'geology' });
    expect(matchPattern('/tags/:tag', '/tags/geology/extra')).toBeNull();
    expect(matchPattern('/tags/:tag', '/tags')).toBeNull();
  });

  it('binds trailing segments to :splat, including none at all', () => {
    expect(matchPattern('/docs/*', '/docs/a/b')).toEqual({ splat: 'a/b' });
    expect(matchPattern('/docs/*', '/docs')).toEqual({ splat: '' });
    expect(matchPattern('/docs/*', '/other')).toBeNull();
  });

  it('rejects a wildcard that is not the final segment', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(matchPattern('/docs/*/edit', '/docs/a/edit')).toBeNull();
    warn.mockRestore();
  });

  it('does not treat a literal dot as a regex wildcard', () => {
    expect(matchPattern('/robots.txt', '/robotsxtxt')).toBeNull();
  });
});

describe('resolveTarget', () => {
  it('accepts a bare string as a target', () => {
    expect(resolveTarget('https://example.org/', {}, url('/about'))).toEqual({
      to: 'https://example.org/',
      status: 302,
    });
  });

  it('substitutes bindings into the destination', () => {
    expect(resolveTarget('https://example.org/:slug', { slug: 'about' }, url('/about'))).toEqual({
      to: 'https://example.org/about',
      status: 302,
    });
  });

  it('leaves a scheme and a port untouched when substituting', () => {
    expect(resolveTarget('http://example.org:8080/:slug', { slug: 'a' }, url('/a'))?.to).toBe(
      'http://example.org:8080/a',
    );
  });

  it('keeps an unbound token as written', () => {
    expect(resolveTarget('https://example.org/:missing', {}, url('/a'))?.to).toBe(
      'https://example.org/:missing',
    );
  });

  it('returns a relative destination for a site-relative target', () => {
    expect(resolveTarget('/submit', {}, url('/for-authors'))).toEqual({
      to: '/submit',
      status: 302,
    });
  });

  it('forwards the incoming query string by default', () => {
    expect(resolveTarget('https://example.org/', {}, url('/about?ref=email'))?.to).toBe(
      'https://example.org/?ref=email',
    );
  });

  it('drops the query string when forward_query is false', () => {
    expect(
      resolveTarget({ to: 'https://example.org/', forward_query: false }, {}, url('/a?ref=email'))
        ?.to,
    ).toBe('https://example.org/');
  });

  it('honours an explicit status', () => {
    expect(resolveTarget({ to: '/b', status: 301 }, {}, url('/a'))?.status).toBe(301);
  });

  it('falls back to 302 for an unsupported status', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(resolveTarget({ to: '/b', status: 418 as never }, {}, url('/a'))?.status).toBe(302);
    warn.mockRestore();
  });

  it('refuses a non-http destination', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(resolveTarget('javascript:alert(1)', {}, url('/a'))).toBeNull();
    expect(resolveTarget('mailto:someone@example.org', {}, url('/a'))).toBeNull();
    warn.mockRestore();
  });

  it('refuses a target that redirects the request to itself', () => {
    expect(resolveTarget('/about', {}, url('/about'))).toBeNull();
    expect(resolveTarget(`${ORIGIN}/about`, {}, url('/about'))).toBeNull();
    expect(resolveTarget('/about', {}, url('/about?ref=email'))).toBeNull();
  });

  it('allows the same path on a different origin', () => {
    expect(resolveTarget('https://example.org/about', {}, url('/about'))?.to).toBe(
      'https://example.org/about',
    );
  });

  it('ignores a missing or empty destination', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(resolveTarget(undefined, {}, url('/a'))).toBeNull();
    expect(resolveTarget({ to: '  ' }, {}, url('/a'))).toBeNull();
    warn.mockRestore();
  });
});

describe('isReservedPath', () => {
  it('covers the paths the theme has to keep serving', () => {
    expect(isReservedPath('/robots.txt')).toBe(true);
    expect(isReservedPath('/sitemap.xml')).toBe(true);
    expect(isReservedPath('/objects.inv')).toBe(true);
    expect(isReservedPath('/favicon.ico')).toBe(true);
    expect(isReservedPath('/login')).toBe(true);
    expect(isReservedPath('/api/ping')).toBe(true);
    expect(isReservedPath('/.well-known/appspecific/x.json')).toBe(true);
    expect(isReservedPath('/previews/abc/def')).toBe(true);
  });

  it('leaves ordinary content paths alone', () => {
    expect(isReservedPath('/about')).toBe(false);
    expect(isReservedPath('/')).toBe(false);
    expect(isReservedPath('/articles/my-paper')).toBe(false);
  });
});

describe('matchRedirect', () => {
  it('returns null without a config', () => {
    expect(matchRedirect(url('/about'), undefined)).toBeNull();
    expect(matchRedirect(url('/about'), {})).toBeNull();
  });

  it('redirects the landing page via $landing', () => {
    const config: ThemeRedirectsConfig = { $landing: 'https://example.org/' };
    expect(matchRedirect(url('/'), config)?.to).toBe('https://example.org/');
    expect(matchRedirect(url('/about'), config)).toBeNull();
  });

  it('redirects every single-segment info page via $info', () => {
    const config: ThemeRedirectsConfig = { $info: 'https://example.org/:slug' };
    expect(matchRedirect(url('/about'), config)?.to).toBe('https://example.org/about');
    expect(matchRedirect(url('/submit'), config)?.to).toBe('https://example.org/submit');
  });

  it('does not apply $info to the landing page or to multi-segment paths', () => {
    const config: ThemeRedirectsConfig = { $info: 'https://example.org/:slug' };
    expect(matchRedirect(url('/'), config)).toBeNull();
    expect(matchRedirect(url('/articles/my-paper'), config)).toBeNull();
  });

  it('strips a sidecar extension from the $info slug', () => {
    const config: ThemeRedirectsConfig = { $info: 'https://example.org/:slug' };
    expect(matchRedirect(url('/about.json'), config)?.to).toBe('https://example.org/about');
  });

  it('does not apply $notFound to a path that would resolve normally', () => {
    expect(matchRedirect(url('/about'), { $notFound: 'https://example.org/' })).toBeNull();
  });

  it('lets a rule carve an exception out of a blanket $info redirect', () => {
    const config: ThemeRedirectsConfig = {
      rules: [{ from: '/submit', to: 'https://example.org/for-authors', status: 301 }],
      $info: 'https://example.org/:slug',
    };
    expect(matchRedirect(url('/submit'), config)).toEqual({
      to: 'https://example.org/for-authors',
      status: 301,
    });
    expect(matchRedirect(url('/about'), config)?.to).toBe('https://example.org/about');
  });

  it('takes the first matching rule', () => {
    const config: ThemeRedirectsConfig = {
      rules: [
        { from: '/docs/*', to: 'https://example.org/first' },
        { from: '/docs/intro', to: 'https://example.org/second' },
      ],
    };
    expect(matchRedirect(url('/docs/intro'), config)?.to).toBe('https://example.org/first');
  });

  it('skips a rule that matches but cannot resolve', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const config: ThemeRedirectsConfig = {
      rules: [
        { from: '/about', to: 'javascript:alert(1)' },
        { from: '/about', to: 'https://example.org/about-us' },
      ],
    };
    expect(matchRedirect(url('/about'), config)?.to).toBe('https://example.org/about-us');
    warn.mockRestore();
  });

  it('never sweeps a reserved path into $info or $notFound', () => {
    const config: ThemeRedirectsConfig = {
      $info: 'https://example.org/:slug',
      $notFound: 'https://example.org/',
    };
    expect(matchRedirect(url('/login'), config)).toBeNull();
    expect(matchRedirect(url('/robots.txt'), config)).toBeNull();
    expect(matchNotFoundRedirect(url('/api/ping'), config)).toBeNull();
  });

  it('does not let a wildcard rule sweep a reserved path either', () => {
    const config: ThemeRedirectsConfig = { rules: [{ from: '/*', to: 'https://example.org/' }] };
    expect(matchRedirect(url('/login'), config)).toBeNull();
    expect(matchRedirect(url('/about'), config)?.to).toBe('https://example.org/');
  });

  it('lets a rule that names a reserved path literally redirect it', () => {
    const config: ThemeRedirectsConfig = {
      rules: [{ from: '/login', to: 'https://auth.example.org/' }],
    };
    expect(matchRedirect(url('/login'), config)?.to).toBe('https://auth.example.org/');
  });

  it('binds :splat and :path in a rule destination', () => {
    const config: ThemeRedirectsConfig = {
      rules: [{ from: '/docs/*', to: 'https://example.org/manual/:splat' }],
    };
    expect(matchRedirect(url('/docs/getting/started'), config)?.to).toBe(
      'https://example.org/manual/getting/started',
    );
  });
});

describe('redirecting everything except articles to another host', () => {
  const config: ThemeRedirectsConfig = {
    $landing: 'https://stage.example/',
    $info: 'https://stage.example/:slug',
    $notFound: 'https://stage.example/:path',
  };
  const www = (path: string) => new URL(path, 'https://www.stage.example');

  it('redirects the landing page and info pages, keeping the query string', () => {
    expect(matchRedirect(www('/'), config)?.to).toBe('https://stage.example/');
    expect(matchRedirect(www('/about?ref=email'), config)?.to).toBe(
      'https://stage.example/about?ref=email',
    );
  });

  it('redirects unknown multi-segment paths, keeping the full path', () => {
    expect(matchNotFoundRedirect(www('/about/team?x=1'), config)?.to).toBe(
      'https://stage.example/about/team?x=1',
    );
  });

  it('leaves articles, their sidecars, and DOI paths alone', () => {
    expect(matchRedirect(www('/articles/my-paper'), config)).toBeNull();
    expect(matchRedirect(www('/articles/my-paper/methods'), config)).toBeNull();
    expect(matchRedirect(www('/articles/my-paper.pdf'), config)).toBeNull();
    expect(matchRedirect(www('/articles/my-paper.json'), config)).toBeNull();
    // DOIs resolve under /articles, so they are covered by the same exclusion.
    expect(matchRedirect(www('/articles/10.1234/abcd'), config)).toBeNull();
  });

  it('leaves the theme-owned routes alone', () => {
    expect(matchRedirect(www('/robots.txt'), config)).toBeNull();
    expect(matchRedirect(www('/sitemap.xml'), config)).toBeNull();
    expect(matchRedirect(www('/objects.inv'), config)).toBeNull();
    expect(matchRedirect(www('/favicon.ico'), config)).toBeNull();
    expect(matchRedirect(www('/login'), config)).toBeNull();
  });

  it('filters redirected pages out of a sitemap path list', () => {
    // Mirrors the expression in the theme's sitemap route; '' is the project index.
    const paths = ['', '/about', '/submit', '/articles/my-paper', '/articles/other'];
    expect(paths.filter((path) => !matchRedirect(www(path || '/'), config))).toEqual([
      '/articles/my-paper',
      '/articles/other',
    ]);
  });

  it('does not loop once the request is already on the destination host', () => {
    const apex = (path: string) => new URL(path, 'https://stage.example');
    expect(matchRedirect(apex('/'), config)).toBeNull();
    expect(matchRedirect(apex('/about'), config)).toBeNull();
    expect(matchNotFoundRedirect(apex('/about/team'), config)).toBeNull();
  });
});

describe('matchNotFoundRedirect', () => {
  it('redirects an unknown path via $notFound', () => {
    const config: ThemeRedirectsConfig = { $notFound: 'https://example.org/' };
    expect(matchNotFoundRedirect(url('/nope/nope'), config)?.to).toBe('https://example.org/');
  });

  it('exposes the requested path as :path', () => {
    const config: ThemeRedirectsConfig = { $notFound: 'https://example.org/search?q=:path' };
    expect(matchNotFoundRedirect(url('/old/page'), config)?.to).toBe(
      'https://example.org/search?q=old/page',
    );
  });

  it('prefers a matching rule over $notFound', () => {
    const config: ThemeRedirectsConfig = {
      rules: [{ from: '/old/*', to: 'https://example.org/archive/:splat', status: 301 }],
      $notFound: 'https://example.org/',
    };
    expect(matchNotFoundRedirect(url('/old/page'), config)).toEqual({
      to: 'https://example.org/archive/page',
      status: 301,
    });
  });

  it('returns null when the journal has configured nothing', () => {
    expect(matchNotFoundRedirect(url('/nope'), {})).toBeNull();
    expect(matchNotFoundRedirect(url('/nope'), undefined)).toBeNull();
  });
});
