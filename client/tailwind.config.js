/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#0d0f12',
        surface: '#14171c',
        elevated: '#1b1f26',
        border: '#262b34',
      },
    },
  },
  plugins: [],
};
