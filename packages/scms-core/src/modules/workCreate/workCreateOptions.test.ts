// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ClientExtension, ServerExtension, WorkCreateOption } from '../extensions/types.js';
import {
  BUILTIN_ARTICLE_WORK_CREATE_OPTION,
  BUILTIN_ARTICLE_WORK_CREATE_OPTION_ID,
} from './builtinArticleOption.js';
import {
  BUILTIN_CHECK_WORK_CREATE_OPTION,
  BUILTIN_CHECK_WORK_CREATE_OPTION_ID,
} from './builtinCheckWorkOption.js';
import {
  getAllRegisteredWorkCreateOptions,
  getAvailableWorkCreateOptions,
  getExtensionWorkCreateOptions,
  hydrateWorkCreateOptions,
  invokeExtensionCreateWorkVersion,
  resolveCreateNewVersionOption,
  toSerializableWorkCreateOptions,
} from './workCreateOptions.js';
import { resolveWorkCreateOptionFromMetadata } from './resolveWorkCreateOption.js';

const depositOption: WorkCreateOption = {
  id: 'deposit-form',
  label: 'Deposit',
  metadataKey: 'deposit',
  startPath: '/app/works/deposit',
  mode: 'standalone',
  extensionId: 'deposit-ext',
};

const MockDepositIcon = () => null;

const mockExtensions: ClientExtension[] = [
  {
    id: 'deposit-ext',
    name: 'Deposit',
    description: 'Deposit',
    registerNavigation: () => [],
    getWorkCreateOptions: () => [
      {
        id: 'deposit-form',
        label: 'Deposit',
        metadataKey: 'deposit',
        startPath: '/app/works/deposit',
        icon: MockDepositIcon,
      },
    ],
    getIcons: () => [{ id: 'deposit-ext', component: MockDepositIcon, tags: ['default'] }],
  },
];

describe('getExtensionWorkCreateOptions', () => {
  it('includes extension options when routes are enabled', () => {
    const options = getExtensionWorkCreateOptions(
      { 'deposit-ext': { routes: true } },
      mockExtensions,
      ['app:works:upload'],
    );
    expect(options).toHaveLength(1);
    expect(options[0]?.id).toBe('deposit-form');
    expect(options[0]?.extensionId).toBe('deposit-ext');
  });

  it('excludes extension options when routes are disabled', () => {
    const options = getExtensionWorkCreateOptions(
      { 'deposit-ext': { routes: false } },
      mockExtensions,
      ['app:works:upload'],
    );
    expect(options).toHaveLength(0);
  });
});

describe('getAvailableWorkCreateOptions', () => {
  it('always includes the built-in Article option by default', () => {
    const options = getAvailableWorkCreateOptions({}, [], []);
    expect(options[0]?.id).toBe(BUILTIN_ARTICLE_WORK_CREATE_OPTION_ID);
  });

  it('merges Article with enabled extension options', () => {
    const options = getAvailableWorkCreateOptions(
      { 'deposit-ext': { routes: true } },
      mockExtensions,
      [],
    );
    expect(options.map((o) => o.id)).toEqual(['deposit-form', 'article']);
  });

  it('includes Check My Work when checks feature scope is present', () => {
    const options = getAvailableWorkCreateOptions({}, [], ['app:works:checks:feature']);
    expect(options.map((o) => o.id)).toEqual(['check', 'article']);
  });

  it('omits Check My Work without checks feature scope', () => {
    const options = getAvailableWorkCreateOptions({}, [], ['app:works:upload']);
    expect(options.map((o) => o.id)).toEqual(['article']);
  });

  it('sorts sortLast options after extension and other built-in options', () => {
    const options = getAvailableWorkCreateOptions(
      { 'deposit-ext': { routes: true } },
      mockExtensions,
      ['app:works:checks:feature'],
    );
    expect(options.map((o) => o.id)).toEqual(['check', 'deposit-form', 'article']);
  });
});

describe('resolveWorkCreateOptionFromMetadata', () => {
  it('falls back to Article when no extension metadata key is present', () => {
    const resolved = resolveWorkCreateOptionFromMetadata({ checks: { enabled: [] } }, [
      BUILTIN_ARTICLE_WORK_CREATE_OPTION,
      BUILTIN_CHECK_WORK_CREATE_OPTION,
      depositOption,
    ]);
    expect(resolved.id).toBe(BUILTIN_ARTICLE_WORK_CREATE_OPTION_ID);
  });

  it('selects the deposit form when metadata.deposit is present', () => {
    const resolved = resolveWorkCreateOptionFromMetadata({ deposit: { title: 'Example' } }, [
      BUILTIN_ARTICLE_WORK_CREATE_OPTION,
      depositOption,
    ]);
    expect(resolved.id).toBe('deposit-form');
  });

  it('prefers extension metadata over Article frontmatter key', () => {
    const resolved = resolveWorkCreateOptionFromMetadata(
      { deposit: {}, 'frontmatter.myst': { title: 'Article' } },
      [BUILTIN_ARTICLE_WORK_CREATE_OPTION, depositOption],
    );
    expect(resolved.id).toBe('deposit-form');
  });
});

describe('getAllRegisteredWorkCreateOptions', () => {
  it('returns extension options regardless of routes config', () => {
    const options = getAllRegisteredWorkCreateOptions(mockExtensions);
    expect(options.map((o) => o.id)).toEqual(['deposit-form']);
    expect(options[0]?.extensionId).toBe('deposit-ext');
  });
});

describe('resolveCreateNewVersionOption', () => {
  it('returns the available extension option for deposit metadata', () => {
    const result = resolveCreateNewVersionOption(
      { deposit: { title: 'Example' } },
      { 'deposit-ext': { routes: true } },
      mockExtensions,
      ['app:works:upload'],
    );
    expect(result).toEqual({ ok: true, option: expect.objectContaining({ id: 'deposit-form' }) });
  });

  it('returns 403 when deposit metadata implies the deposit form but routes are disabled', () => {
    const result = resolveCreateNewVersionOption(
      { deposit: { title: 'Example' } },
      { 'deposit-ext': { routes: false } },
      mockExtensions,
      ['app:works:upload'],
    );
    expect(result).toEqual({
      ok: false,
      error: 'The "Deposit" create flow is not available.',
      status: 403,
    });
  });

  it('falls back to Article for non-extension metadata', () => {
    const result = resolveCreateNewVersionOption(
      { checks: { enabled: [] } },
      { 'deposit-ext': { routes: true } },
      mockExtensions,
      [],
    );
    expect(result).toEqual({ ok: true, option: BUILTIN_ARTICLE_WORK_CREATE_OPTION });
  });
});

describe('invokeExtensionCreateWorkVersion', () => {
  const args = {
    ctx: {} as never,
    workId: 'work-1',
    sourceVersionMetadata: {},
    defaultTitle: 'Title',
  };

  it('returns null when extensionId is missing', async () => {
    await expect(invokeExtensionCreateWorkVersion([], undefined, args)).resolves.toBeNull();
  });

  it('returns null when no matching extension is registered', async () => {
    await expect(invokeExtensionCreateWorkVersion([], 'deposit-ext', args)).resolves.toBeNull();
  });

  it('returns null when the extension has no createWorkVersion handler', async () => {
    const extensions: ServerExtension[] = [
      {
        id: 'deposit-ext',
        name: 'Deposit',
        description: 'Deposit',
        registerNavigation: () => [],
      },
    ];
    await expect(
      invokeExtensionCreateWorkVersion(extensions, 'deposit-ext', args),
    ).resolves.toBeNull();
  });

  it('dispatches to the matching extension handler', async () => {
    const createWorkVersion = vi.fn(async () => ({
      success: true,
      workVersionId: 'work-version-1',
      redirectPath: '/deposit',
    }));
    const extensions: ServerExtension[] = [
      {
        id: 'deposit-ext',
        name: 'Deposit',
        description: 'Deposit',
        registerNavigation: () => [],
        createWorkVersion,
      },
    ];

    await expect(
      invokeExtensionCreateWorkVersion(extensions, 'deposit-ext', args),
    ).resolves.toEqual({
      success: true,
      workVersionId: 'work-version-1',
      redirectPath: '/deposit',
    });
    expect(createWorkVersion).toHaveBeenCalledWith(args);
  });
});

describe('toSerializableWorkCreateOptions / hydrateWorkCreateOptions', () => {
  it('strips icon from loader payload and re-attaches from client extension registry', () => {
    const full = getAvailableWorkCreateOptions(
      { 'deposit-ext': { routes: true } },
      mockExtensions,
      [],
    );
    const serialized = toSerializableWorkCreateOptions(full);

    expect(serialized.every((option) => !('icon' in option))).toBe(true);

    const hydrated = hydrateWorkCreateOptions(serialized, mockExtensions);
    expect(hydrated.find((o) => o.id === 'article')?.icon).toBe(
      BUILTIN_ARTICLE_WORK_CREATE_OPTION.icon,
    );
    expect(hydrated.find((o) => o.id === 'deposit-form')?.icon).toBe(MockDepositIcon);
  });

  it('falls back to extension default icon when option omits icon in getWorkCreateOptions', () => {
    const extensionsWithoutOptionIcon: ClientExtension[] = [
      {
        ...mockExtensions[0]!,
        getWorkCreateOptions: () => [
          {
            id: 'deposit-form',
            label: 'Deposit',
            metadataKey: 'deposit',
            startPath: '/app/works/deposit',
          },
        ],
      },
    ];
    const serialized = toSerializableWorkCreateOptions([
      {
        id: 'deposit-form',
        label: 'Deposit',
        metadataKey: 'deposit',
        startPath: '/app/works/deposit',
        extensionId: 'deposit-ext',
      },
    ]);
    const hydrated = hydrateWorkCreateOptions(serialized, extensionsWithoutOptionIcon);
    expect(hydrated[0]?.icon).toBe(MockDepositIcon);
  });
});
