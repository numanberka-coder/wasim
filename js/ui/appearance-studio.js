import { switchPhoneTheme } from '../phone/theme.js';
import { state } from '../state.js';
import { WALLPAPER_PRESETS } from '../config.js';
import { onTabChange } from './tabs.js';
import { initColorTools } from './color-tools.js';
import { initAppearanceProfiles } from './appearance-profiles.js';
import { refreshSample, updateSampleText } from './appearance-sample.js';

const el = id => document.getElementById(id);
const editorKey = 'wa_sim_editor_theme_v1';

function editorTheme(light) {
  document.body.classList.toggle('theme-light', light);
  document.querySelectorAll('[data-editor-theme]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.editorTheme === (light ? 'light' : 'dark')));
  });
  el('actionThemeToggleBtn')?.setAttribute('aria-pressed', String(light));
}

export function toggleEditorTheme() {
  const light = !document.body.classList.contains('theme-light');
  editorTheme(light);
  try { localStorage.setItem(editorKey, light ? 'light' : 'dark'); } catch { /* Oturum tercihi */ }
}

function section(key, names) {
  const page = document.createElement('section');
  page.id = 'studio-' + key;
  page.className = 'studio-page';
  for (const name of names) {
    const item = el('settings' + name + 'Accordion');
    // Mobil panel yalnızca eski akordeonları yönetir.
    item.removeAttribute('data-setting-accordion');
    item.open = true;
    item.querySelector('summary').hidden = true;
    item.className = 'studio-group';
    page.append(item);
  }
  return page;
}

function wallpaperTiles() {
  const picker = el('wallpaperPreset');
  const tiles = document.createElement('div');
  tiles.className = 'studio-tiles';
  for (const option of picker.options) {
    const preset = WALLPAPER_PRESETS[option.value];
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.wallpaper = option.value;
    const swatch = document.createElement('span');
    if (preset) {
      swatch.style.background = preset.background;
      swatch.style.backgroundSize = preset.size || 'auto';
      swatch.style.backgroundBlendMode = preset.blend || 'normal';
    } else {
      swatch.className = option.value;
    }
    button.append(swatch, option.textContent.replace('Açık Varsayılan', 'Açık').replace('Varsayılan', 'Klasik'));
    button.onclick = () => {
      picker.value = option.value;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    };
    tiles.append(button);
  }
  const field = picker.closest('.form-group');
  field.hidden = true;
  field.after(tiles);
  return tiles;
}

function buildPages() {
  const panel = el('settings');
  const theme = section('theme', ['Theme', 'Wallpaper']);
  const bubbles = section('bubbles', ['Typography', 'Bubbles']);
  const header = section('header', ['Header']);
  const phone = section('phone', ['StatusBar']);
  header.insertAdjacentHTML('afterbegin', '<label class="checkbox-row"><input type="checkbox" id="studioMembers">Başlıkta katılımcıları göster</label>');
  header.querySelector('#studioMembers').onchange = e => state.set('settings.showMembers', e.target.checked);
  const sample = el('taskAppearanceSample');
  panel.replaceChildren(sample, theme, bubbles, header, phone);
  panel.classList.add('studio');
  theme.insertAdjacentHTML('afterbegin', '<h3>Telefon teması</h3>');
  el('settingsWallpaperAccordion').insertAdjacentHTML('beforebegin', '<h3>Duvar kâğıdı</h3>');
  theme.insertAdjacentHTML('beforeend', `<h3>Düzenleyici teması</h3>
    <div class="studio-editor"><button type="button" data-editor-theme="dark">Koyu</button>
    <button type="button" data-editor-theme="light">Açık</button></div>`);
  theme.querySelectorAll('[data-editor-theme]').forEach(button => {
    button.onclick = () => { if (button.getAttribute('aria-pressed') !== 'true') toggleEditorTheme(); };
  });
  try { editorTheme(localStorage.getItem(editorKey) === 'light'); } catch { editorTheme(false); }
  bubbles.insertAdjacentHTML('afterbegin', '<label for="studioLine">Önizlemedeki mesaj</label><select id="studioLine"></select>');
  el('studioLine').onchange = () => updateSampleText(sample);
  el('fontSizeControl').closest('.range-row').after(el('bubbleSizeControl').closest('.range-row'));
  el('taskAdvanced-typography').querySelector('summary').textContent = 'Satır aralığı ve iç boşluk';
  el('taskAdvanced-statusbar').querySelector('summary').textContent = 'Operatör, renk ve ölçüler';
  el('statusTimeInput').insertAdjacentHTML('afterend', '<button type="button" id="studioClock" class="secondary">Gerçek saat</button>');
  el('studioClock').onclick = () => {
    el('statusTimeInput').value = '';
    el('statusTimeInput').dispatchEvent(new Event('input', { bubbles: true }));
  };
  const power = el('batteryPercentInput');
  power.type = 'range';
  power.parentNode.classList.replace('form-group', 'range-row');
  power.insertAdjacentHTML('afterend', '<output id="studioLevel" for="batteryPercentInput"></output>');
  return { theme, sample, tiles: wallpaperTiles() };
}

// Görünüm geçmişine oynatma, okundu bilgisi veya konuşma içeriği girmez.
function read() {
  const { tickStatus, ...appearance } = state.get('settings');
  return { operatorName: 'Turkcell', ...appearance };
}

function same(a, b) {
  return Object.keys(a).every(key => a[key] === b[key]) && Object.keys(a).length === Object.keys(b).length;
}

function installHistory(panel, render) {
  let gesture;
  let current = read(), initial = current, lastField = null, comparing = false, restoring = false;
  const undo = el('studioUndo'), compare = el('studioCompare');
  const history = [];
  function buttons() {
    undo.disabled = !history.length;
    compare.disabled = same(initial, current);
  }
  function startSession() {
    initial = current = read();
    history.length = 0;
    refreshSample();
    lastField = null;
    buttons();
  }
  function apply(patch) {
    const current = state.get('settings');
    const base = restoring ? current : switchPhoneTheme(current, patch.theme);
    state.set('settings', { ...base, ...patch });
    render();
  }
  state.subscribe(path => {
    if (!path) { startSession(); return; }
    if (path !== 'settings' && !path.startsWith('settings.')) return;
    const next = read();
    if (same(next, current)) return;
    if (!restoring) {
      const focused = document.activeElement;
      const field = gesture || (panel.contains(focused) && focused.matches('input,select') ? focused : null);
      if (!lastField || lastField !== field) {
        history.push(current);
        if (history.length > 24) history.shift();
      }
      lastField = field;
    }
    current = next;
    buttons();
  });
  // Bir sürükleme veya tek bir sıfırlama bir geri alma adımıdır.
  panel.addEventListener('click', e => {
    if (e.target.closest('button')) {
      gesture = {};
      queueMicrotask(() => { gesture = null; });
    }
  }, true);
  panel.addEventListener('change', () => { if (!gesture) lastField = null; });
  panel.addEventListener('focusout', () => { lastField = null; });
  undo.onclick = () => {
    if (!history.length) return;
    restoring = true;
    try { apply(history.pop()); } finally { restoring = false; lastField = null; }
  };
  function before() {
    if (compare.disabled || comparing) return;
    comparing = true;
    el('taskAppearanceSample').dataset.comparing = 'true';
    compare.textContent = 'Önceki hâli';
    refreshSample(initial);
  }
  function after() {
    if (!comparing) return;
    comparing = false;
    delete el('taskAppearanceSample').dataset.comparing;
    compare.textContent = 'Öncesi';
    refreshSample();
  }
  compare.onpointerdown = event => { compare.setPointerCapture?.(event.pointerId); before(); };
  compare.onpointerup = compare.onlostpointercapture = compare.onpointercancel = compare.onblur = after;
  compare.onkeydown = event => { if ([' ', 'Enter'].includes(event.key)) { event.preventDefault(); before(); } };
  compare.onkeyup = after;
  compare.oncontextmenu = event => event.preventDefault();
  window.addEventListener('blur', after);
  onTabChange(id => { if (id === 'settings') startSession(); });
  document.addEventListener('workspace:opened', event => { if (event.detail.key === 'settings') startSession(); });
  return { read, apply };
}

export function initStudio(render) {
  const panel = el('settings');
  if (!panel || panel.classList.contains('studio')) return;
  const { theme, sample, tiles } = buildPages();
  const history = installHistory(panel, render);
  const profiles = initAppearanceProfiles(theme, history);
  // Profillere uzun bir menünün sonuna kaydırmadan ulaşılabilsin.
  el('settingsThemeAccordion').after(theme.querySelector('.appearance-profiles'));
  initColorTools();

  function choose(key) {
    panel.dataset.part = key;
    panel.querySelectorAll('.studio-page').forEach(page => { page.hidden = page.id !== 'studio-' + key; });
    sample.querySelectorAll('.studio-nav button').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.part === key));
    });
    const scroll = panel.closest('.mobile-overlay-body') || panel;
    scroll.scrollTop = 0;
  }
  sample.addEventListener('click', e => {
    const part = e.target.closest('[data-part]');
    if (part && sample.contains(part)) choose(part.dataset.part);
  });
  function sync() {
    const s = state.get('settings');
    profiles.refresh();
    tiles.querySelectorAll('button').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.wallpaper === s.wallpaperPreset));
    });
    el('studioMembers').checked = !!s.showMembers;
    el('studioLevel').textContent = '%' + s.batteryPercent;
    el('studioClock').setAttribute('aria-pressed', String(!s.statusTimeOverride));
    el('batteryPercentInput').disabled = !s.batteryVisible;
  }
  state.subscribe(path => { if (!path || path === 'settings' || path.startsWith('settings.')) sync(); });
  sync();
  choose('theme');
  refreshSample();
}
