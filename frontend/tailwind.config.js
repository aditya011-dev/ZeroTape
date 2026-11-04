/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0a0f14',
        panel: '#0f161d',
        panel2: '#131e28',
        line: '#1e2c3a',
        zt: {
          yellow: '#facc15',
          cyan: '#22d3ee',
          teal: '#2dd4bf',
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
