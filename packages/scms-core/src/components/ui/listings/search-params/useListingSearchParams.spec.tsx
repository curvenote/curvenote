// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';
import {
  applyListingParams,
  followShownParams,
  useListingNavigationPending,
  useListingSearchParams,
} from './useListingSearchParams.js';

function Probe() {
  const [searchParams] = useListingSearchParams();
  const pending = useListingNavigationPending();
  return <output data-pending={pending}>{searchParams.toString()}</output>;
}

function routerAt(
  url: string,
  load: () => Promise<null>,
  act: () => Promise<null> = () => new Promise(() => {}),
) {
  return createMemoryRouter(
    [
      { path: '/works', element: <Probe />, loader: load, action: act },
      { path: '/other', element: <Probe />, loader: load },
    ],
    { initialEntries: [url], hydrationData: { loaderData: { 0: null } } },
  );
}

describe('useListingSearchParams', () => {
  it('reads the URL the listing is loading, before its loader returns', async () => {
    let release = () => {};
    const router = routerAt('/works?statuses=a', () => Promise.resolve(null));
    await router.navigate('/works?statuses=a');
    router.routes[0].loader = () => new Promise((done) => (release = () => done(null)));
    void router.navigate('/works?statuses=a%2Cb');
    await new Promise((done) => setTimeout(done, 0));
    expect(router.state.navigation.state).toBe('loading');
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    expect(html).toContain('statuses=a%2Cb');
    expect(html).toContain('data-pending="true"');
    release();
  });

  it('keeps the current URL while another page loads', async () => {
    const router = routerAt('/works?statuses=a', () => Promise.resolve(null));
    await router.navigate('/works?statuses=a');
    router.routes[1].loader = () => new Promise(() => {});
    void router.navigate('/other?statuses=b');
    await new Promise((done) => setTimeout(done, 0));
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    expect(html).toContain('statuses=a');
    expect(html).toContain('data-pending="false"');
  });
});

describe('useListingSearchParams and a form post', () => {
  it('keeps the current URL while a form posts to the same page', async () => {
    const router = routerAt('/works?statuses=a', () => Promise.resolve(null));
    await router.navigate('/works?statuses=a');
    void router.navigate('/works', { formMethod: 'post', formData: new FormData() });
    await new Promise((done) => setTimeout(done, 0));
    expect(router.state.navigation.state).toBe('submitting');
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    expect(html).toContain('statuses=a');
    expect(html).toContain('data-pending="false"');
  });

  it('keeps the current URL while the page reloads after the post', async () => {
    const router = routerAt(
      '/works?statuses=a',
      () => Promise.resolve(null),
      () => Promise.resolve(null),
    );
    await router.navigate('/works?statuses=a');
    router.routes[0].loader = () => new Promise(() => {});
    void router.navigate('/works', { formMethod: 'post', formData: new FormData() });
    await new Promise((done) => setTimeout(done, 0));
    expect(router.state.navigation.state).toBe('loading');
    expect(router.state.navigation.formMethod?.toLowerCase()).toBe('post');
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    expect(html).toContain('statuses=a');
    expect(html).toContain('data-pending="false"');
  });
});

describe('followShownParams', () => {
  it('keeps a sent change across a re-render that shows the same params', () => {
    const committed = new URLSearchParams('statuses=a');
    const shown = { current: committed };
    const latest = { current: committed };
    applyListingParams(latest, new URLSearchParams('statuses=a%2Cb'), () => {});
    followShownParams(shown, latest, committed);
    expect(latest.current.toString()).toBe('statuses=a%2Cb');
  });

  it('follows the page once it shows new params', () => {
    const shown = { current: new URLSearchParams('statuses=a') };
    const latest = { current: new URLSearchParams('statuses=a%2Cb') };
    const loaded = new URLSearchParams('statuses=a%2Cb');
    followShownParams(shown, latest, loaded);
    expect(latest.current).toBe(loaded);
  });
});

describe('applyListingParams', () => {
  it('builds a second change on the first, before the page re-renders', () => {
    const latest = { current: new URLSearchParams('statuses=a') };
    const sent: string[] = [];
    const add = (id: string) => (prev: URLSearchParams) => {
      const next = new URLSearchParams(prev);
      next.set('statuses', [prev.get('statuses'), id].filter(Boolean).join(','));
      return next;
    };
    applyListingParams(latest, add('b'), (value) => sent.push(value.toString()));
    applyListingParams(latest, add('c'), (value) => sent.push(value.toString()));
    expect(sent).toEqual(['statuses=a%2Cb', 'statuses=a%2Cb%2Cc']);
  });

  it('takes plain params as they are', () => {
    const latest = { current: new URLSearchParams('q=old') };
    const sent: string[] = [];
    applyListingParams(latest, new URLSearchParams('q=new'), (value) =>
      sent.push(value.toString()),
    );
    expect(sent).toEqual(['q=new']);
    expect(latest.current.toString()).toBe('q=new');
  });
});
