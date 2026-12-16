// JS-side references to the CSS palette in global.css, so there is one source of truth.
export const colors = {
  bg: 'var(--color-bg)',
  surface: 'var(--color-surface)',
  line: 'var(--color-line)',
  ink: 'var(--color-ink)',
  inkSoft: 'var(--color-ink-soft)',
  rose: 'var(--color-rose)',
  roseLine: 'var(--color-rose-line)',
  coral: 'var(--color-coral)',
  sky: 'var(--color-sky)',
  skyInk: 'var(--color-sky-ink)',
} as const;
