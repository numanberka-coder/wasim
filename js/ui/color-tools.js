import { THEME_DEFAULTS } from '../config.js';
import { state } from '../state.js';
import { createElement as el } from '../utils.js';

const RECENT_KEY = 'wasim-recent-colors-v1';
const FIELDS = ['wallpaperColor', 'headerColor', 'headerTextColor', 'headerIconColor', 'bubbleInColor', 'bubbleOutColor', 'statusBarColor'];
const PRESETS = {
  dark: ['#1f2c33', '#005c4b', '#234b73', '#613f72', '#834330'],
  light: ['#ffffff', '#d4f5e2', '#cce7ff', '#eee2ff', '#ffddd2'],
};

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

// Küçültülmüş görselin yakın tonlarını grupla. Saydam pikseller palete girmez.
export function paletteFromPixels(data) {
  const bins = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const key = ((data[i] >> 5) << 6) | ((data[i + 1] >> 5) << 3) | (data[i + 2] >> 5);
    const bin = bins.get(key) || { count: 0, sums: [0, 0, 0] };
    bin.count++;
    for (let c = 0; c < 3; c++) bin.sums[c] += data[i + c];
    bins.set(key, bin);
  }
  const result = [];
  for (const { count, sums } of [...bins.values()].sort((a, b) => b.count - a.count)) {
    const rgb = sums.map(n => Math.round(n / count));
    if (result.every(color => rgb.some((n, c) => Math.abs(n - color[c]) >= 36))) result.push(rgb);
    if (result.length === 5) break;
  }
  return result.map(rgb => '#' + rgb.map(n => n.toString(16).padStart(2, '0')).join(''));
}

async function imagePalette(url) {
  if (typeof url !== 'string' || !url.startsWith('data:image/')) return [];
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 40;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0, 40, 40);
  return paletteFromPixels(ctx.getImageData(0, 0, 40, 40).data);
}

function loadRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY));
    return Array.isArray(list) ? list.map(normalizeHex).filter(Boolean).slice(0, 5) : [];
  } catch { return []; }
}

function resolveColors(settings) {
  const defaults = THEME_DEFAULTS[settings.theme] || THEME_DEFAULTS.dark;
  const colors = {};
  for (const key of FIELDS) {
    // Açık temanın yarı saydam beyaz simgesi, yerel renk seçicide beyaz ile temsil edilir.
    colors[key] = normalizeHex(settings[key]) || normalizeHex(defaults[key]) || '#ffffff';
  }
  colors.statusBarColor = normalizeHex(settings.statusBarColor) || colors.headerColor;
  return colors;
}

function warning(key, colors, light) {
  let ratio;
  if (key === 'bubbleOutColor' || key === 'bubbleInColor') {
    ratio = contrastRatio(colors[key], light ? '#111b21' : '#e9edef');
  } else if (key === 'statusBarColor') {
    ratio = contrastRatio(colors[key], light ? '#ffffff' : '#e9edef');
  } else if (key === 'headerIconColor' || key === 'headerTextColor') {
    ratio = contrastRatio(colors[key], colors.headerColor);
  } else return '';
  const icon = key === 'headerIconColor';
  if (ratio >= (icon ? 3 : 4.5)) return '';
  return (icon ? 'Simgelerin' : 'Yazının') + ' kontrastı düşük (' + ratio.toFixed(2).replace('.', ',') + '∶1).';
}

function buildControl(input, key, remember) {
  const name = input.labels?.[0]?.textContent.trim() || 'Renk';
  const hex = el('input', {
    className: 'color-hex', type: 'text', autocomplete: 'off', autocapitalize: 'characters',
    spellcheck: 'false', 'aria-label': name + ' (HEX)', enterkeyhint: 'done',
  });
  const toggle = el('button', {
    type: 'button', 'aria-expanded': 'false', 'aria-label': name + ' paleti',
    'aria-controls': input.id + 'Palette',
  }, ['Palet']);
  const palette = el('div', { className: 'color-palette', id: input.id + 'Palette' });
  palette.hidden = true;
  const feedback = el('div', { role: 'status', className: 'color-feedback', id: input.id + 'Feedback' });
  hex.setAttribute('aria-describedby', feedback.id);
  const row = el('div', { className: 'color-fields' });
  const tools = el('div', { className: 'color-tools' }, [row, feedback, palette]);
  input.before(tools);
  row.append(input, hex, toggle);

  function apply(value) {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function commit() {
    const value = normalizeHex(hex.value);
    hex.setAttribute('aria-invalid', String(!value));
    if (!value) {
      feedback.textContent = 'Örnek HEX kodu #005C4B';
      return;
    }
    hex.value = value.toUpperCase();
    if (input.value !== value) apply(value);
    else feedback.textContent = warning(key, resolveColors(state.get('settings')), state.get('settings.theme') === 'light');
  }
  hex.addEventListener('change', commit);
  hex.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit();
      if (normalizeHex(hex.value)) hex.blur();
    }
  });
  input.addEventListener('change', () => remember(input.value));
  toggle.addEventListener('click', () => {
    palette.hidden = !palette.hidden;
    toggle.setAttribute('aria-expanded', String(!palette.hidden));
    if (!palette.hidden) paintPalette();
  });
  let groups, lastPalette;
  function paintPalette() {
    if (palette.hidden) return;
    const signature = JSON.stringify(groups);
    if (signature !== lastPalette) {
      lastPalette = signature;
      const previous = palette.contains(document.activeElement) ? document.activeElement.dataset.color : null;
      palette.replaceChildren();
      for (const [title, values] of groups) {
        if (!values.length) continue;
        const strip = el('div', { className: 'color-strip', role: 'group', 'aria-label': title });
        for (const value of values) {
          const swatch = el('button', {
            type: 'button', 'aria-label': title + ' ' + value.toUpperCase(), dataset: { color: value },
            onClick: () => apply(value),
          });
          swatch.style.setProperty('--swatch', value);
          strip.append(swatch);
        }
        palette.append(el('span', {}, [title]), strip);
      }
      if (previous) {
        const target = [...palette.querySelectorAll('button')].find(b => b.dataset.color === previous);
        (target || toggle).focus({ preventScroll: true });
      }
    }
    palette.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.color === input.value)));
  }
  return (colors, light, recent, extracted) => {
    if (input.value !== colors[key]) input.value = colors[key];
    if (document.activeElement !== hex) {
      hex.value = input.value.toUpperCase();
      hex.removeAttribute('aria-invalid');
    }
    const message = warning(key, colors, light);
    if (feedback.textContent !== message) feedback.textContent = message;
    groups = [['Koyu tonlar', PRESETS.dark], ['Açık tonlar', PRESETS.light],
      ['Son kullanılanlar', recent], ['Duvar kâğıdından', extracted]];
    paintPalette();
  };
}

export function initColorTools() {
  let recent = loadRecent(), extracted = [], lastImage;
  const controls = [];
  function remember(value) {
    recent = [value, ...recent.filter(item => item !== value)].slice(0, 5);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(recent)); } catch { /* Oturum için sakla. */ }
    refresh();
  }
  for (const key of FIELDS) {
    const input = document.getElementById(key === 'wallpaperColor' ? key : key + 'Input');
    if (input && !input.closest('.color-tools')) controls.push(buildControl(input, key, remember));
  }
  function refresh(path) {
    if (path && path !== 'settings' && path !== 'settings.theme' && path !== 'settings.wallpaperImageDataUrl'
      && !FIELDS.some(key => path === 'settings.' + key)) return;
    const settings = state.get('settings');
    const image = settings.wallpaperImageDataUrl;
    if (image !== lastImage) {
      lastImage = image;
      extracted = [];
      if (image) imagePalette(image).then(colors => {
        if (lastImage !== image) return;
        extracted = colors;
        refresh();
      }).catch(() => { /* Geçersiz görsel, diğer paletler kullanılabilir. */ });
    }
    const colors = resolveColors(settings);
    for (const update of controls) update(colors, settings.theme === 'light', recent, extracted);
  }
  refresh();
  return state.subscribe(refresh);
}
