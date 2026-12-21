import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { PaginationLink } from './generated/ui/pagination.js';

function RouterLink({ to, children, ...props }: React.ComponentProps<'a'> & { to: string }) {
  return (
    <a href={to} data-router-link {...props}>
      {children}
    </a>
  );
}

describe('PaginationLink', () => {
  test('asChild puts the link props on the child element', () => {
    const html = renderToStaticMarkup(
      <PaginationLink asChild isActive className="mx-1">
        <RouterLink to="/p/2" data-testid="x">
          2
        </RouterLink>
      </PaginationLink>,
    );
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="/p/2"');
    expect(html).toContain('data-router-link');
    expect(html).toContain('data-testid="x"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('data-active="true"');
    // The link's look and the class passed to it reach the child.
    expect(html).toContain('cn:size-8');
    expect(html).toContain('mx-1');
    expect(html).toContain('>2</a>');
  });

  test('without asChild it renders its own anchor', () => {
    const html = renderToStaticMarkup(
      <PaginationLink href="/p/3" isActive={false}>
        3
      </PaginationLink>,
    );
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).toContain('href="/p/3"');
    expect(html).toContain('data-slot="pagination-link"');
    expect(html).not.toContain('aria-current');
  });
});
