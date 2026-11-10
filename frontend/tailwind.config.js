/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Console palette — "The Public Record" (Direction C, owner's
        // verdict 2026-11-09): a light paper world. Ground #FAFAF8,
        // paper #FFFFFF, ink #0A0A0A text and hard borders, signature
        // green for good, amber for attention, red for urgent, blue
        // for calm information — the state colours ride in FILLED
        // chips with words, never as bare pale text. The slate scale
        // is re-based as the mirror of the old dark ramp, so every
        // slate-* utility keeps its role (50 = strongest text,
        // 950 = faintest surface) on paper.
        ink: '#FAFAF8',
        panel: '#FFFFFF',
        panel2: '#F4F2EC',
        raise: '#FFFFFF',
        line: '#0A0A0A',
        slate: {
          50: '#0A0A0A',
          100: '#171713',
          200: '#2A2A24',
          300: '#43423A',
          400: '#5C5A51',
          500: '#716E63',
          600: '#7A776B',
          700: '#A9A69B',
          800: '#CFCBC0',
          900: '#E3E0D6',
          950: '#EDEBE3',
        },
        zt: {
          // The console's semantic colour system (owner direction,
          // 2026-11-05) — one colour per meaning, everywhere, now in
          // Direction C's values:
          //   teal (signature green) = good · done · approved · healthy
          //   yellow (amber)         = attention · waiting · warming
          //   rose (red)             = urgent · needs you now · blocked
          //   cyan (blue)            = information · in-progress · focus
          yellow: '#D97706',
          rose: '#DC2626',
          cyan: '#2563EB',
          teal: '#16A34A',
        },
        // Front-door tokens, same Direction C world: ground, paper,
        // ink, signature green. (The names are historical — void is
        // now the page ground, paper is the ink text colour.)
        void: '#FAFAF8',
        coal: '#FFFFFF',
        coal2: '#F4F2EC',
        paper: '#0A0A0A',
        signal: '#16A34A',
      },
      fontFamily: {
        sans: ['"Work Sans"', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['Outfit', '"Work Sans"', 'system-ui', 'sans-serif'],
        grotesk: ['"Work Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
        // The Experience keeps its own two voices (owner: the
        // Experience changes colour only, everything else stays) —
        // these tokens pin its original typefaces whatever the rest
        // of the product does.
        grot: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'],
        serifd: ['Fraunces', 'Georgia', 'serif'],
      },
    },
  },
  plugins: [],
}
