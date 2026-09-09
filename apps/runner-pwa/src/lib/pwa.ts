/**
 * PWA chrome colours. The manifest and the browser's own UI need sRGB hex, not a
 * CSS variable, so these are the rendered values of `--road` from `globals.css`
 * and the one sanctioned place outside that file where a colour is written down.
 * Keep them in step with the tokens.
 */
export const THEME_COLOR = {
  light: '#F2F3F5',
  dark: '#0D1117',
} as const;

export const APP_NAME = 'Errand Runner';
