/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect, vi } from 'vitest';
import { formatSiteDTO } from './get.server.js';
import type { Context } from '../../context.server.js';

// Mock the dependencies
vi.mock('../../domains.server', () => ({
  createSiteRootUrl: vi.fn((site) => {
    const domain = site.domains.find((d: any) => d.default) ?? site.domains[0];
    return domain ? `https://${domain.hostname}` : undefined;
  }),
}));

vi.mock('../../format.server', () => ({
  formatFooterLinks: vi.fn(() => []),
  formatSocialLinks: vi.fn(() => []),
}));

// Mock context
const createMockContext = (): Context =>
  ({
    asApiUrl: vi.fn((path: string) => `https://api.example.com/v1${path}`),
    asBaseUrl: vi.fn((path: string) => `https://app.example.com${path}`),
  }) as any;

describe('formatSiteDTO', () => {
  test('should use domain-based URL when site has default domain', () => {
    const ctx = createMockContext();
    const site = {
      id: 'site1',
      name: 'test-site',
      title: 'Test Site',
      private: false,
      restricted: true,
      external: false,
      description: 'Test description',
      default_workflow: 'SIMPLE',
      domains: [
        { id: 'domain1', hostname: 'example.com', default: false },
        { id: 'domain2', hostname: 'journal.example.com', default: true },
      ],
      collections: [],
      metadata: {
        tagline: 'Test tagline',
        logo: 'logo.png',
        logo_dark: 'logo-dark.png',
      },
    };

    const result = formatSiteDTO(ctx, site as any);

    expect(result.url).toBe('https://journal.example.com');
    expect(result.links.html).toBe('https://journal.example.com');
    expect(result.links.self).toBe('https://api.example.com/v1/sites/test-site');
  });

  test('should use first domain when no default is set', () => {
    const ctx = createMockContext();
    const site = {
      id: 'site1',
      name: 'test-site',
      title: 'Test Site',
      private: false,
      restricted: true,
      external: false,
      description: 'Test description',
      default_workflow: 'SIMPLE',
      domains: [
        { id: 'domain1', hostname: 'first.com', default: false },
        { id: 'domain2', hostname: 'second.com', default: false },
      ],
      collections: [],
      metadata: {},
    };

    const result = formatSiteDTO(ctx, site as any);

    expect(result.url).toBe('https://first.com');
    expect(result.links.html).toBe('https://first.com');
  });

  test('should return undefined URLs when site has no domains', () => {
    const ctx = createMockContext();
    const site = {
      id: 'site1',
      name: 'test-site',
      title: 'Test Site',
      private: false,
      restricted: true,
      external: false,
      description: 'Test description',
      default_workflow: 'SIMPLE',
      domains: [],
      collections: [],
      metadata: {},
    };

    const result = formatSiteDTO(ctx, site as any);

    expect(result.url).toBeUndefined();
    expect(result.links.html).toBeUndefined();
    expect(result.links.self).toBe('https://api.example.com/v1/sites/test-site');
  });

  test('should preserve API URLs for API resources', () => {
    const ctx = createMockContext();
    const site = {
      id: 'site1',
      name: 'test-site',
      title: 'Test Site',
      private: false,
      restricted: true,
      external: false,
      description: 'Test description',
      default_workflow: 'SIMPLE',
      domains: [{ id: 'domain1', hostname: 'journal.com', default: true }],
      collections: [],
      metadata: {},
    };

    const result = formatSiteDTO(ctx, site as any);

    // Domain-based URLs for site content
    expect(result.url).toBe('https://journal.com');
    expect(result.links.html).toBe('https://journal.com');

    // API URLs for API resources
    expect(result.links.self).toBe('https://api.example.com/v1/sites/test-site');
    expect(result.links.collections).toBe('https://api.example.com/v1/sites/test-site/collections');
    expect(result.links.works).toBe('https://api.example.com/v1/sites/test-site/works');
  });
});

describe('formatSiteDTO tags', () => {
  const baseDbo = {
    id: 'site1',
    name: 'science',
    title: 'Science',
    private: false,
    restricted: true,
    external: false,
    description: 'Test description',
    default_workflow: 'SIMPLE',
    metadata: {},
    collections: [],
    domains: [],
  };

  test('maps the tag catalog', () => {
    const ctx = createMockContext();
    const dto = formatSiteDTO(ctx, {
      ...baseDbo,
      tags: [
        { id: 'tag2', name: 'blog-post', label: 'Blog Post' },
        { id: 'tag1', name: 'editors-pick', label: 'Editors Pick' },
      ],
    } as never);

    expect(dto.tags).toEqual([
      { name: 'blog-post', label: 'Blog Post' },
      { name: 'editors-pick', label: 'Editors Pick' },
    ]);
  });

  test('returns an empty catalog when the caller include omits tags', () => {
    const ctx = createMockContext();
    const dto = formatSiteDTO(ctx, baseDbo as never);
    expect(dto.tags).toEqual([]);
  });
});

describe('formatSiteDTO compute hubs', () => {
  const dbo = {
    id: 'site1',
    name: 'science',
    title: 'Science',
    metadata: {
      theme_config: {
        jupyter: { binderUrlOverride: 'https://old.example.com/', launchBinder: true },
      },
    },
    collections: [],
    domains: [],
  };
  const hub = {
    kind: 'BINDERHUB',
    url: 'https://binder.example.com/',
    title: 'Example Binder',
    description: null,
    icon: null,
    client_proxy_url: null,
    git_puller_target_path: null,
  };

  test("patches the site's hub into its theme config", () => {
    const dto = formatSiteDTO(createMockContext(), {
      ...dbo,
      computeHubs: [{ kind: null, compute_hub: hub }],
    } as never);
    expect(dto.theme_config?.jupyter).toEqual({
      binderUrlOverride: 'https://binder.example.com/',
      launchBinder: true,
    });
  });

  test('sends the stored theme config when the hubs were not included', () => {
    const dto = formatSiteDTO(createMockContext(), {
      ...dbo,
      computeHubs: [{ id: 'link1', compute_hub_id: 'hub1', kind_id: null }],
    } as never);
    expect(dto.theme_config).toEqual(dbo.metadata.theme_config);
  });

  test('switches compute off when no hub is on the site and no server is named', () => {
    const dto = formatSiteDTO(createMockContext(), {
      ...dbo,
      metadata: { theme_config: { jupyter: { launchBinder: true } } },
      computeHubs: [],
      computeHubAccess: [],
    } as never);
    expect(dto.theme_config).toEqual({});
  });

  test('keeps a server named in the theme config when no hub is on the site', () => {
    const dto = formatSiteDTO(createMockContext(), {
      ...dbo,
      computeHubs: [],
      computeHubAccess: [],
    } as never);
    expect(dto.theme_config).toEqual(dbo.metadata.theme_config);
  });
});
