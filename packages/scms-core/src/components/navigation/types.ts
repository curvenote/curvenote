export type ServerSideMenuContents = {
  sectionName?: string;
  menus: {
    name: string;
    label: string;
    icon?: string;
    url: string;
    end?: boolean;
    requiredScope?: string; // Optional scope required to see this menu item
  }[];
}[];

export type MenuSubItem = {
  label: string;
  url: string;
  logo?: string;
  siteName?: string;
  badge?: string;
};

export type MenuContents = {
  sectionName?: string;
  menus: {
    default?: boolean;
    name: string;
    icon?: React.ReactNode;
    label: string;
    url: string;
    end?: boolean;
    /** Active or not, when the address alone can't tell (a view in the query, say). */
    active?: boolean;
    subMenus?: MenuSubItem[];
    /**
     * Scopes the user needs, all of them, to see this item. Only an extension's
     * navigation reads it, through `registerExtensionNavigation`'s `canSee`.
     */
    scopes?: string[];
    /** Keep its sub-menus shown. Default true; false shows them only on this entry or one of them. */
    open?: boolean;
  }[];
}[];
