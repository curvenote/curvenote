import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { DoubleSidebarTrigger, closesPhoneMenu } from './double-sidebar.js';

describe('DoubleSidebarTrigger', () => {
  test('throws outside a DoubleSidebar', () => {
    expect(() => renderToString(createElement(DoubleSidebarTrigger))).toThrow(
      'useDoubleSidebar must be used within a DoubleSidebar.',
    );
  });
});

describe('closesPhoneMenu', () => {
  const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };

  test('a plain left click on a link closes the menu, even when its router already prevented the default', () => {
    const prevented = { ...plain, defaultPrevented: true };
    expect(closesPhoneMenu(prevented, true)).toBe(true);
  });

  test('a ctrl or meta click on a link leaves it open', () => {
    expect(closesPhoneMenu({ ...plain, ctrlKey: true }, true)).toBe(false);
    expect(closesPhoneMenu({ ...plain, metaKey: true }, true)).toBe(false);
  });

  test('a click that is not on a link, or not the left button, leaves it open', () => {
    expect(closesPhoneMenu(plain, false)).toBe(false);
    expect(closesPhoneMenu({ ...plain, button: 1 }, true)).toBe(false);
  });
});
