/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', 'Inter', '"Segoe UI"', 'Roboto', 'system-ui', 'sans-serif'],
      },
      colors: {
        accent: { DEFAULT: '#3b82f6', soft: '#60a5fa', deep: '#2563eb' },
        ink: {
          950: '#08090c', 900: '#0d0f14', 850: '#12151c', 800: '#171b24', 700: '#222836', 600: '#2f3747', 500: '#4b5568', 400: '#7a8499', 300: '#a3acbf', 200: '#cfd5e1', 100: '#e8ebf2', 50: '#f5f7fa',
        },
      },
      borderRadius: { xl2: '1.25rem' },
      keyframes: {
        fadeUp: { '0%': { opacity: 0, transform: 'translateY(6px)' }, '100%': { opacity: 1, transform: 'none' } },
        sheetUp: { '0%': { transform: 'translateY(100%)' }, '100%': { transform: 'none' } },
        fadeIn: { '0%': { opacity: 0 }, '100%': { opacity: 1 } },
        breathe: { '0%,100%': { transform: 'scale(1)', opacity: 0.55 }, '50%': { transform: 'scale(1.12)', opacity: 0.15 } },
      },
      animation: {
        fadeUp: 'fadeUp .28s ease-out both',
        sheetUp: 'sheetUp .28s cubic-bezier(.2,.8,.2,1) both',
        fadeIn: 'fadeIn .2s ease-out both',
        breathe: 'breathe 3.2s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
