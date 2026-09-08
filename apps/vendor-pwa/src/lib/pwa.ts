/**
 * PWA chrome colours. Browsers and the manifest need sRGB hex, not CSS variables — these
 * are the rendered values of `--canvas` (light / dark) from `globals.css`, and the ONE
 * sanctioned place outside that file where a colour is written. Keep them in step.
 */
export const THEME_COLOR = {
  light: '#F6F5F2',
  dark: '#23211F',
} as const;

export const APP_NAME = 'Errand Vendor';
