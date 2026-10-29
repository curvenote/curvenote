import type { MystPlugin } from 'myst-common';
import { articlesDirective } from './directives/articles.js';
import { collectionsDirective } from './directives/collections.js';
import { anyWidget } from '@curvenote/any-widget';
import { zarrViewer } from './directives/zarr.js';
import { heroDirective } from './directives/hero.js';
import { footerDirective } from './directives/footer.js';
import { blueskyDirective } from './directives/bluesky.js';
import { blogCardDirective } from './directives/blog.js';
import { personDirective } from './directives/person.js';

const plugin: MystPlugin = {
  name: 'Curvenote Plugin',
  directives: [
    articlesDirective,
    collectionsDirective,
    anyWidget,
    zarrViewer,
    heroDirective,
    footerDirective,
    blueskyDirective,
    blogCardDirective,
    personDirective,
  ],
  roles: [],
  transforms: [],
};

export default plugin;
