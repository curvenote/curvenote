import preset from './tailwind.preset';

export default {
  darkMode: ['class'],
  content: [
    './app/**/*.{ts,tsx,jsx,js}',
    '../../packages/**/*.{ts,tsx}',
    '../../ee/**/*.{ts,tsx}',
    '../../extensions/**/*.{ts,tsx}',
    // The image editor (@curvenote/image-editor), used for submission thumbnails and banners.
    '../../packages/image-editor/src/**/*.{ts,tsx}',
    './node_modules/@curvenote/check-ui/{src,dist}/**/*.{ts,tsx,jsx,js}',
  ],
  presets: [preset],
  theme: {
    extend: {
      screens: {
        xs: '30rem',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'var(--cn-radius-md, calc(var(--radius) - 2px))',
        sm: 'var(--cn-radius-sm, calc(var(--radius) - 4px))',
      },
      keyframes: {
        bounce: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
        load: {
          '0%': { width: '40%' },
          '100%': { width: '95%' },
        },
      },
      animation: {
        'bounce-load': 'bounce 2s ease-in-out infinite',
        load: 'load 4s ease-out forwards',
      },
    },
  },
};
