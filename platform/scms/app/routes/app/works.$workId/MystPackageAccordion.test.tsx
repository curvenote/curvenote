/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoutesStub } from 'react-router';
import { MystPackageAccordion } from './MystPackageAccordion';

function render() {
  const Stub = createRoutesStub([
    {
      path: '/',
      Component: () => <MystPackageAccordion version={{ id: 'wv_1', work_id: 'wrk_fgfr' }} />,
    },
  ]);
  return renderToStaticMarkup(<Stub initialEntries={['/']} />);
}

describe('MystPackageAccordion', () => {
  it('keeps the file icon out of the trigger rotation, which only turns the chevron', () => {
    const trigger = render().match(
      /<button[^>]*data-slot="accordion-trigger"[^>]*>(.*?)<\/button>/,
    );
    expect(trigger?.[1]).toContain('Web Article package');
    expect(trigger?.[1].startsWith('<span')).toBe(true);
  });

  it('marks the row with the package icon the card uses for MyST uploads', () => {
    expect(render()).toContain('lucide-package');
  });
});
