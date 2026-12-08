import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: ['class', '[data-theme="dark"]'],
  content: [
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        'surface-raised': 'var(--surface-raised)',
        border: 'var(--border)',
        text: 'var(--text)',
        muted: 'var(--text-muted)',
        faint: 'var(--text-faint)',
        brand: {
          50: 'var(--brand-50)',
          600: 'var(--brand-600)',
          700: 'var(--brand-700)',
        },
        severity: {
          critical: 'var(--sev-critical)',
          'critical-bg': 'var(--sev-critical-bg)',
          high: 'var(--sev-high)',
          'high-bg': 'var(--sev-high-bg)',
          medium: 'var(--sev-medium)',
          'medium-bg': 'var(--sev-medium-bg)',
          low: 'var(--sev-low)',
          'low-bg': 'var(--sev-low-bg)',
        },
        status: {
          open: 'var(--status-open)',
          'open-bg': 'var(--status-open-bg)',
          investigating: 'var(--status-investigating)',
          'investigating-bg': 'var(--status-investigating-bg)',
          resolved: 'var(--status-resolved)',
          'resolved-bg': 'var(--status-resolved-bg)',
          reopened: 'var(--status-reopened)',
          'reopened-bg': 'var(--status-reopened-bg)',
        },
        state: {
          pass: 'var(--state-pass)',
          fail: 'var(--state-fail)',
          warning: 'var(--state-warning)',
          neutral: 'var(--state-neutral)',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['var(--font-jetbrains-mono)', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: {
        control: '6px',
        card: '10px',
        pill: '999px',
      },
      boxShadow: {
        floating: 'var(--shadow-floating)',
      },
    },
  },
  plugins: [],
};

export default config;
