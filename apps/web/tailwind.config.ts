import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    borderRadius: {
      none: '0px',
      DEFAULT: '0px',
    },
    extend: {
      colors: {
        obsidian: '#0A0A0A',
        graphite: '#161616',
        ember: {
          DEFAULT: '#FF5500',
          hover: '#E04B00',
        },
        alabaster: '#F5F5F7',
        hairline: {
          dark: '#262626',
          light: '#E4E4E7',
        },
        status: {
          active: '#16A34A',
          error: '#DC2626',
        },
      },
      fontFamily: {
        sans: ['var(--font-jakarta)', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
