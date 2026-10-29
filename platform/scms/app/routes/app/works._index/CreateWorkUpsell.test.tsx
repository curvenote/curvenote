// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type * as ScmsCore from '@curvenote/scms-core';
import { CreateWorkUpsellDialog, createWorkHelpMessage } from './CreateWorkUpsell';

// Radix renders dialogs in a portal, which renders nothing on the server, so render inline.
vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsCore>();
  return {
    ...actual,
    ui: {
      ...actual.ui,
      SimpleDialog: ({
        title,
        children,
        footerButtons,
      }: {
        title: ReactNode;
        children: ReactNode;
        footerButtons: { label: string; variant?: string }[];
      }) => (
        <div>
          <h2>{title}</h2>
          {children}
          {footerButtons.map((button) => (
            <button key={button.label} data-variant={button.variant ?? 'default'}>
              {button.label}
            </button>
          ))}
        </div>
      ),
    },
  };
});

function render(workLabel: string) {
  return renderToStaticMarkup(
    <CreateWorkUpsellDialog
      open
      onOpenChange={() => {}}
      onContactSupport={() => {}}
      workLabel={workLabel}
    />,
  );
}

describe('CreateWorkUpsellDialog', () => {
  it('says what creating works unlocks and how to get it', () => {
    const html = render('work');
    expect(html).toContain('<h2>Create and upload works</h2>');
    expect(html).toContain(
      'Upload manuscripts and files, then send them on to sites and repositories. Contact support to get access.',
    );
    expect(html).not.toContain('integrity');
  });

  it('offers Contact support as the primary action and Not now as the secondary one', () => {
    const html = render('work');
    expect(html).toContain('<button data-variant="default">Contact support</button>');
    expect(html).toContain('<button data-variant="outline">Not now</button>');
  });

  it("uses the deployment's label for works", () => {
    const html = render('article');
    expect(html).toContain('<h2>Create and upload articles</h2>');
  });
});

describe('createWorkHelpMessage', () => {
  it('asks for upload access in My Works', () => {
    expect(createWorkHelpMessage('work')).toBe(
      "Hi, I'd like access to create and upload works in My Works. Could you turn it on for my account?",
    );
  });

  it("uses the deployment's label for works", () => {
    expect(createWorkHelpMessage('article')).toBe(
      "Hi, I'd like access to create and upload articles in My Articles. Could you turn it on for my account?",
    );
  });
});
