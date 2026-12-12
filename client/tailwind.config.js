/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        velora: {
          emerald: '#183D35',
          'emerald-dark': '#102A24',
          sage: '#78917B',
          'soft-sage': '#D8DCCB',
          ivory: '#F5F1E8',
          'ivory-light': '#FAF8F3',
          sand: '#B99B72',
          charcoal: '#35423B',
          white: '#FFFFFF',
        },
      },
      fontFamily: {
        heading: ['"Bodoni Moda"', 'Georgia', 'serif'],
        sans: ['"Lato"', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        subtle: '0 4px 20px rgba(24, 61, 53, 0.06)',
        elevated: '0 12px 32px rgba(24, 61, 53, 0.10)',
      },
    },
  },
  plugins: [],
};
