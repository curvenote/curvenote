import type { DirectiveSpec, GenericNode } from 'myst-common';

export const blogCardDirective: DirectiveSpec = {
  name: 'card:blog',
  doc: 'A card that is great for a blog post, showing a thumbnail, date and tags',
  arg: {
    type: 'myst',
    doc: 'Title of the blog post',
  },
  options: {
    url: { type: String, doc: 'Link to the blog post', alias: ['link'] },
    image: { type: String, doc: 'Image for a file' },
    date: { type: String, doc: 'URL of the logo' },
    tags: { type: String, doc: 'Comma separated tags' },
  },
  body: {
    type: 'myst',
    doc: 'Blog card description',
  },
  run(data, vfile, ctx) {
    const children: GenericNode[] = [];
    if (data.arg) {
      children.push({
        type: 'cardTitle',
        children: data.arg as GenericNode[],
      });
    }
    if (data.options?.image) {
      children.push({ type: 'image', kind: 'thumbnail', url: data.options?.image });
    }
    children.push({
      type: 'div',
      kind: 'body',
      children: [...((data.body as GenericNode[]) ?? [])],
    });
    const card = {
      type: 'card',
      kind: 'blog',
      url: data.options?.url as string | undefined,
      children,
      data: {} as Record<string, any>,
    };
    if (data.options?.date) card.data.date = data.options.date;
    if (data.options?.tags) {
      const tags = (data.options.tags as string)
        .split(/[,;\t]/)
        .map((t) => t.trim())
        .filter((t) => !!t);
      if (tags.length > 0) card.data.tags = tags;
    }
    return [card];
  },
};
