import type { Config } from 'tailwindcss'

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      screens: {
        'xs': '480px',
        'sm': '640px',
        'md': '768px',
        'lg': '1024px',
        'xl': '1280px',
        '2xl': '1536px',
      },
      colors: {
        ivory: '#F8FCFF',
        cream: '#E4F5FB',
        peach: '#BCEAF5',
        beige: '#C9DCE5',
        mocha: '#395C78',
        sage: '#7892A7',
        champagne: '#D9F8FC',
        rose: '#C6D8E6',
        'deep-rose': '#B9CCDB',
        'dusty-peach': '#00C7E6',
        'crystal-silver': '#C9DCE5',
        'electric-aqua': '#00C7E6',
        'royal-blue': '#C6D8E6',
        'primary-blue': '#C6D8E6',
        'soft-blue': '#C8DAE8',
        'deeper-blue': '#B9CCDB',
        'deep-ocean': '#163B66',
        'glacier-blue': '#BCEAF5',
        'ice-blue': '#E4F5FB',
        neutral: {
          50: '#F8FCFF',
          100: '#FFFFFF',
          150: '#F3FAFD',
          200: '#DCEAF1',
          300: '#C9DCE5',
          400: '#7892A7',
          500: '#7892A7',
          600: '#395C78',
          700: '#395C78',
          800: '#163B66',
          900: '#163B66',
        },
      },
      fontFamily: {
        sans: ['var(--font-manrope)', 'system-ui', 'sans-serif'],
        display: ['Space Grotesk', 'system-ui', 'sans-serif'],
      },
      animation: {
        'fade-in': 'fadeIn 0.3s ease-in',
        'fade-in-up': 'fadeInUp 0.5s ease-out',
        'slide-in-right': 'slideInRight 0.3s ease-out',
        'scale-in': 'scaleIn 0.2s ease-out',
        'bounce-subtle': 'bounceSubtle 0.5s ease-in-out',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        fadeInUp: {
          '0%': { opacity: '0', transform: 'translateY(20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideInRight: {
          '0%': { transform: 'translateX(100%)' },
          '100%': { transform: 'translateX(0)' },
        },
        scaleIn: {
          '0%': { transform: 'scale(0.9)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        bounceSubtle: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-5px)' },
        },
      },
      boxShadow: {
        'soft': '0 2px 15px -3px rgba(0, 0, 0, 0.07), 0 10px 20px -2px rgba(0, 0, 0, 0.04)',
        'medium': '0 4px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 30px -5px rgba(0, 0, 0, 0.04)',
      },
    },
  },
  plugins: [],
}
export default config
