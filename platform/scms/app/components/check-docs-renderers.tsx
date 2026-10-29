import { createElement } from 'react';
import { MyST, type NodeRenderer, type NodeRenderers } from '@curvenote/render-base';

/**
 * Renderers for the check documentation on the build page (`<Checks>`' "more information"),
 * which are MyST pages from checks.curvenote.com. SCMS doesn't use the themes' renderers
 * (@curvenote/renderers is React 19 and brings theme-ui with it), so these map the common
 * nodes onto plain elements, styled by the surrounding `.article` prose. Any other node
 * still renders its content through <MyST>'s fallback.
 */

const children: NodeRenderer = ({ node }) => <MyST ast={node.children} />;

const element =
  (tag: string): NodeRenderer =>
  ({ node, className }) =>
    createElement(tag, { className }, <MyST ast={node.children} />);

const Heading: NodeRenderer = ({ node }) =>
  createElement(
    `h${Math.min(Math.max(node.depth ?? 2, 1), 6)}`,
    null,
    <MyST ast={node.children} />,
  );

const List: NodeRenderer = ({ node }) =>
  createElement(
    node.ordered ? 'ol' : 'ul',
    { start: node.ordered ? (node.start ?? undefined) : undefined },
    <MyST ast={node.children} />,
  );

const Link: NodeRenderer = ({ node }) => (
  <a href={node.url} target="_blank" rel="noreferrer">
    <MyST ast={node.children} />
  </a>
);

const Admonition: NodeRenderer = ({ node }) => (
  <aside className="pl-4 my-4 border-l-4 border-blue-500">
    <MyST ast={node.children} />
  </aside>
);

export const CHECK_DOCS_RENDERERS: NodeRenderers = {
  text: ({ node }) => <>{node.value}</>,
  paragraph: element('p'),
  heading: Heading,
  emphasis: element('em'),
  strong: element('strong'),
  delete: element('del'),
  subscript: element('sub'),
  superscript: element('sup'),
  inlineCode: ({ node }) => <code>{node.value}</code>,
  code: ({ node }) => (
    <pre>
      <code>{node.value}</code>
    </pre>
  ),
  link: Link,
  list: List,
  listItem: element('li'),
  blockquote: element('blockquote'),
  thematicBreak: () => <hr />,
  break: () => <br />,
  admonition: Admonition,
  admonitionTitle: element('strong'),
  image: ({ node }) => <img src={node.url} alt={node.alt ?? ''} />,
  table: ({ node }) => (
    <table>
      <tbody>
        <MyST ast={node.children} />
      </tbody>
    </table>
  ),
  tableRow: element('tr'),
  tableCell: ({ node }) =>
    createElement(node.header ? 'th' : 'td', null, <MyST ast={node.children} />),
  block: children,
  root: children,
};
