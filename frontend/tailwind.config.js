/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Console palette — the minimalist glass console (beta.35,
        // owner's approval 2026-11-27: the approved glass mock is
        // the console's theme of record, superseding the beta.29 iOS
        // skin). These tokens are used ONLY by the console (.zt-app):
        // the front door keeps Direction C through its own tokens
        // below (void / coal / paper / signal) and never touches
        // these. The console now speaks the glass language: a warm
        // gradient ground, frosted white panels, ink #201D15 text,
        // warm hairlines, and the semantic state colours. The slate
        // scale keeps its roles (50 = strongest text, 950 = faintest
        // surface) in warm ink tones.
        // Every console token is a CSS variable (defined in
        // index.css): the light values live at :root, and the dark
        // values under .zt-app.zt-dark — so the console's dark mode
        // (beta.29 polish round, 2026-11-12) flips the whole console
        // by flipping variables on its root alone. The front door
        // never carries .zt-dark and never uses these tokens, so it
        // can never flip.
        ink: 'rgb(var(--zt-ink) / <alpha-value>)',
        panel: 'rgb(var(--zt-panel) / <alpha-value>)',
        panel2: 'rgb(var(--zt-panel2) / <alpha-value>)',
        raise: 'rgb(var(--zt-raise) / <alpha-value>)',
        line: 'rgb(var(--zt-line) / <alpha-value>)',
        slate: {
          50: 'rgb(var(--zt-slate-50) / <alpha-value>)',
          100: 'rgb(var(--zt-slate-100) / <alpha-value>)',
          200: 'rgb(var(--zt-slate-200) / <alpha-value>)',
          300: 'rgb(var(--zt-slate-300) / <alpha-value>)',
          400: 'rgb(var(--zt-slate-400) / <alpha-value>)',
          500: 'rgb(var(--zt-slate-500) / <alpha-value>)',
          600: 'rgb(var(--zt-slate-600) / <alpha-value>)',
          700: 'rgb(var(--zt-slate-700) / <alpha-value>)',
          800: 'rgb(var(--zt-slate-800) / <alpha-value>)',
          900: 'rgb(var(--zt-slate-900) / <alpha-value>)',
          950: 'rgb(var(--zt-slate-950) / <alpha-value>)',
        },
        zt: {
          // The console's semantic colour system (owner direction,
          // 2026-11-05) — one colour per meaning, everywhere, now in
          // the iOS system values (beta.29):
          //   teal (signature green) = good · done · approved · the tint
          //   yellow (iOS orange)    = attention · waiting · warming
          //   rose (iOS red)         = urgent · needs you now · blocked
          //   cyan (iOS blue)        = information · in-progress · focus
          yellow: 'rgb(var(--zt-yellow) / <alpha-value>)',
          rose: 'rgb(var(--zt-rose) / <alpha-value>)',
          cyan: 'rgb(var(--zt-cyan) / <alpha-value>)',
          teal: 'rgb(var(--zt-teal) / <alpha-value>)',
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
