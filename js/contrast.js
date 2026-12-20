import { THEME_DEFAULTS } from './config.js';

export function normalizeHex(value) {
  const hex = String(value).trim().replace(/^#/, '').toLowerCase();
  if (/^[a-f0-9]{3}$/.test(hex)) return '#' + [...hex].map(c => c + c).join('');
  return /^[a-f0-9]{6}$/.test(hex) ? '#' + hex : null;
}

// sRGB → doğrusal parlaklık. Normal metin için 4,5 ve simgeler için 3 kullanılır.
function luminance(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map(pair => {
    const c = parseInt(pair, 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  const l = luminance(a), r = luminance(b);
  return (Math.max(l, r) + 0.05) / (Math.min(l, r) + 0.05);
}

export function statusBackground(settings) {
  const defaults = THEME_DEFAULTS[settings.theme] || THEME_DEFAULTS.dark;
  return normalizeHex(settings.statusBarColor) || defaults.statusBarColor;
}

export function statusInk(settings) {
  const custom = normalizeHex(settings.statusBarTextColor);
  if (custom) return custom;
  const background = normalizeHex(settings.statusBarColor);
  if (!background) return (THEME_DEFAULTS[settings.theme] || THEME_DEFAULTS.dark).statusBarTextColor;
  return contrastRatio(background, '#000000') > contrastRatio(background, '#ffffff') ? '#000000' : '#ffffff';
}
