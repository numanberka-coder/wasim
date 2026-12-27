import { THEME_DEFAULTS, WALLPAPER_PRESETS } from '../config.js';
import { normalizeHex } from '../contrast.js';

const overrides = ['headerTextColor', 'headerIconColor', 'bubbleInColor', 'bubbleOutColor',
  'statusBarColor', 'statusBarTextColor'];

// Store only the inactive theme's non-default values. Keep the active palette
// in the original fields so older projects and appearance profiles still work.
function palette(theme, source = {}) {
  const defaults = THEME_DEFAULTS[theme];
  const preset = source.wallpaperPreset;
  const image = typeof source.wallpaperImageDataUrl === 'string' && /^data:image\//i.test(source.wallpaperImageDataUrl);
  const wallpaperPreset = Object.hasOwn(WALLPAPER_PRESETS, preset) || preset === 'custom-color'
    || (preset === 'custom-image' && image) ? preset : defaults.wallpaperPreset;
  return {
    headerColor: normalizeHex(source.headerColor) || defaults.headerColor,
    ...Object.fromEntries(overrides.map(key => [key, normalizeHex(source[key])])),
    wallpaperPreset,
    wallpaperColor: normalizeHex(source.wallpaperColor) || defaults.wallpaperColor,
    wallpaperImageDataUrl: wallpaperPreset === 'custom-image' ? source.wallpaperImageDataUrl : null,
  };
}

export function switchPhoneTheme(settings, theme) {
  if (!['dark', 'light'].includes(theme) || settings.theme === theme) return settings;
  const previous = theme === 'light' ? 'dark' : 'light';
  const current = palette(previous, settings);
  const defaults = palette(previous);
  const custom = Object.fromEntries(Object.entries(current).filter(([key, value]) => value !== defaults[key]));
  const saved = settings.inactivePalette;
  const destination = saved?.theme === theme ? saved : {};
  return {
    ...settings, theme, ...palette(theme, destination),
    inactivePalette: Object.keys(custom).length ? { theme: previous, ...custom } : null,
  };
}
