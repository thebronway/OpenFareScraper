const colors = require('tailwindcss/colors');

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './src/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      keyframes: {
        // A toast card replacing the previous one (search progress stages)
        'toast-card-in': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'toast-card-in': 'toast-card-in 180ms ease-out',
      },
      colors: {
        indigo: colors.slate,
        gunmetal: {
          nav: '#0f0f11',
          canvas: '#1c1c1e',
          card: '#0f0f11',
          border: '#2d2d31',
          muted: '#9aa0a6',
        },
      },
      fontFamily: {
        sans: [
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'Liberation Mono',
          'Courier New',
          'monospace',
        ],
      },
    },
  },
  plugins: [],
};