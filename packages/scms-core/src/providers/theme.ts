// Theme values without React, so server code can check a theme without loading the provider.
export enum Theme {
  DARK = 'dark',
  LIGHT = 'light',
}

export const themes: Array<Theme> = Object.values(Theme);

export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && themes.includes(value as Theme);
}
