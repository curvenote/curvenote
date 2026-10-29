import type { DirectiveSpec, GenericNode } from 'myst-common';

export const personDirective: DirectiveSpec = {
  name: 'person',
  doc: 'An card for showing a person, for example, in a lab group',
  options: {
    name: { type: String, doc: 'URL of the logo' },
    position: { type: String, doc: "Person's role or position" },
    pronouns: { type: String, doc: "Person's pronouns" },
    description: { type: 'myst', doc: 'Short description to show in the card' },
    github: { type: String, doc: 'Github Username' },
    twitter: { type: String, doc: 'Twitter Username' },
    linkedin: { type: String, doc: 'LinkedIn Username' },
    bluesky: { type: String, doc: 'Bluesky Username' },
    orcid: { type: String, doc: 'ORCID identifier, e.g. `0000-0000-0000-0000`' },
    website: { type: String, doc: 'URL of the persons website' },
    email: { type: String, doc: 'Email address' },
    image: {
      type: String,
      doc: 'Image of the person, preferably a centered head shot. The card may scale.',
    },
    reverse: { type: Boolean, doc: 'Put the image on the right' },
  },
  body: {
    type: 'myst',
    doc: 'A biography or more information about the person. If a thematic break (`---`) is used, you will split the image part of the card, and the content below the break is shown as full width.',
  },
  run(data, vfile, ctx) {
    const children: GenericNode[] = [];
    if (data.options?.name) {
      children.push({
        type: 'cardTitle',
        children: [{ type: 'text', value: data.options.name as string }],
      });
    }
    if (data.options?.image) {
      children.push({ type: 'image', kind: 'person', url: data.options?.image });
    }
    children.push({
      type: 'div',
      kind: 'body',
      children: [...((data.body as GenericNode[]) ?? [])],
    });
    const person = {
      type: 'card',
      kind: 'person',
      children,
      data: { ...data.options },
    };
    return [person];
  },
};
