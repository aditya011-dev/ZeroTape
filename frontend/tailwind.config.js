/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Console palette — "Ink & Signal", same system as the front door:
        // near-black ink surfaces, warm ivory text, signal lime for
        // action/state. The slate scale is re-based on warm paper greys so
        // every existing slate-* utility renders warm, not blue-grey.
        ink: '#0C0C0E',
        panel: '#121214',
        panel2: '#17171A',
        raise: '#1D1D23',
        line: '#26262B',
        slate: {
          50: '#FAF8F1',
          100: '#F4F1E6',
          200: '#E7E3D5',
          300: '#CFC9B8',
          400: '#A8A294',
          500: '#8A8578',
          600: '#6B675C',
          700: '#4A473F',
          800: '#33312C',
          900: '#232320',
          950: '#171716',
        },
        zt: {
          // The console's semantic colour system (owner direction,
          // 2026-11-05) — one colour per meaning, everywhere:
          //   teal (signal lime) = good · done · approved · healthy
          //   yellow (amber)     = attention · waiting · warming
          //   rose (pinkish-red) = urgent · needs you now · blocked · vetoed
          //   cyan (calm blue)   = information · in-progress · focus
          yellow: '#FFB224',
          rose: '#FF5C7A',
          cyan: '#7CC7FF',
          teal: '#BFFF3C',
        },
        // Front-door ("Ink & Signal") tokens — additive; the console palette
        // above is untouched.
        void: '#0C0C0E',
        coal: '#121214',
        coal2: '#17171A',
        paper: '#F4F1E6',
        signal: '#BFFF3C',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['Fraunces', 'Georgia', 'serif'],
        grotesk: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [],
}
