// Reuse the active paper and ink colors without remounting an account
// form (and losing its input) when the writer's lighting changes.
export const accountAppearance = {
  variables: {
    colorPrimary: 'var(--action)',
    colorPrimaryForeground: 'var(--page)',
    colorNeutral: 'var(--ink)',
    colorForeground: 'var(--ink)',
    colorMutedForeground: 'var(--muted)',
    colorBackground: 'var(--page)',
    colorInput: 'var(--desk)',
    colorInputForeground: 'var(--ink)',
    colorRing: 'var(--action)',
    colorBorder: 'var(--line)',
    fontFamily: 'var(--font-sans)',
    borderRadius: '0.25rem',
  },
} as const;
