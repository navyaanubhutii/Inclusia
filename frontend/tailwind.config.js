/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Inclusia primary palette — indigo/purple (accessibility-first, distinct from Indriya's amber)
        inclusia: {
          primary: '#4f46e5',  // indigo-600
          'primary-hover': '#4338ca',  // indigo-700
          'primary-light': '#e0e7ff',  // indigo-100
          accent: '#0d9488',   // teal-600
          'accent-hover': '#0f766e',   // teal-700
          'accent-light': '#ccfbf1',   // teal-100
          bg: '#f5f3ff',       // very light indigo tint
          surface: '#ffffff',
        },
        // Neutral ink palette (preserved from original for accessibility)
        ink: {
          950: '#020617',
          900: '#0f172a',
          800: '#1e293b',
          700: '#334155',
          600: '#475569',
          500: '#64748b',
          400: '#94a3b8',
          300: '#cbd5e1',
          200: '#e2e8f0',
          100: '#f1f5f9',
          50:  '#f8fafc',
        },
      },
      fontFamily: {
        // Atkinson Hyperlegible Next — accessibility-first, dyslexia-friendly
        sans: [
          'Atkinson Hyperlegible Next',
          'Atkinson Hyperlegible',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace'],
      },
      ringWidth: {
        '3': '3px',
        '4': '4px',
      },
      boxShadow: {
        'inclusia': '0 4px 24px -4px rgba(79, 70, 229, 0.18)',
        'inclusia-lg': '0 8px 40px -8px rgba(79, 70, 229, 0.25)',
      },
      keyframes: {
        'fade-in': {
          '0%': { opacity: '0', transform: 'translateY(12px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in': {
          '0%': { opacity: '0', transform: 'translateX(-16px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        'pulse-ring': {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(79, 70, 229, 0.4)' },
          '50%': { boxShadow: '0 0 0 8px rgba(79, 70, 229, 0)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.4s ease-out both',
        'slide-in': 'slide-in 0.3s ease-out both',
        'pulse-ring': 'pulse-ring 2s cubic-bezier(0.4,0,0.6,1) infinite',
      },
    },
  },
  plugins: [],
}
