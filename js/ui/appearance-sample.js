import { statusBackground, statusInk } from '../contrast.js';
import { state } from '../state.js';
import { THEME_DEFAULTS, WALLPAPER_PRESETS } from '../config.js';
import { parseScript } from '../features/script-parser.js';
import { memberNames } from '../phone/header.js';
import { normalizeDeviceProfile } from '../phone/device-profiles.js';
import { nowTime } from '../utils.js';
import { UI_ICON_SVG as icons } from './ui-icons.js';

const sections = [
  ['theme', 'Tema', icons.image], ['bubbles', 'Balonlar', icons.messageCircle],
  ['header', 'Başlık', icons.layoutTop], ['phone', 'Telefon', icons.smartphone],
];

export function createAppearanceSample(appearance, onPreview) {
  const sample = document.createElement('section');
  sample.id = 'taskAppearanceSample';
  sample.className = 'task-appearance-sample';
  sample.setAttribute('aria-label', 'Dokunarak düzenlenebilen canlı örnek');
  sample.innerHTML = `
    <div class="studio-tools">
      <button type="button" id="studioUndo" disabled>Geri al</button>
      <button type="button" id="studioCompare" aria-label="Önceki görünüm için basılı tut" disabled>Öncesi</button>
      <button type="button" id="taskFullPreview">Tam önizleme</button>
    </div>
    <div class="task-sample-phone">
      <button type="button" class="studio-status" data-part="phone" aria-label="Saat ve pil ayarları">
        <span class="task-sample-clock"></span><span class="studio-operator"></span>
      </button>
      <button type="button" class="task-sample-header" data-part="header" aria-label="Başlık renklerini düzenle">
        <span class="studio-avatar"></span><span class="studio-title"><span></span><small></small></span><span class="studio-more" aria-hidden="true">⋮</span>
      </button>
      <div class="task-sample-chat">
        <button type="button" class="studio-wall" data-part="theme" aria-label="Duvar kâğıdı ve tema"></button>
        <button type="button" class="task-sample-in" data-part="bubbles" aria-label="Gelen balonu düzenle"><strong></strong><span></span></button>
        <button type="button" class="task-sample-out" data-part="bubbles" aria-label="Giden balonu düzenle"><span></span></button>
      </div>
    </div>
    <div class="studio-nav" role="group" aria-label="Görünüm araçları">${sections.map(([key, name, icon]) =>
      `<button type="button" data-part="${key}" aria-controls="studio-${key}">${icon}${name}</button>`).join('')}</div>`;
  const iconsRow = document.querySelector('.phone .status-right').cloneNode(true);
  iconsRow.querySelector('#batteryPercent').removeAttribute('id');
  sample.querySelector('.studio-status').append(iconsRow);
  appearance.prepend(sample);
  sample.querySelector('#taskFullPreview').addEventListener('click', () => onPreview?.());
}

// Senaryo önizlemesi salt okunurdur. Oynatma sırasını ve sohbet geçmişini değiştirmez.
export function sampleMessages(script) {
  return parseScript(script).filter(m => m.type === 'msg' && m.text);
}

const cache = new WeakMap();
export function updateSampleText(sample) {
  const script = state.get('player.script') || '';
  const self = state.get('selfName');
  const picker = document.getElementById('studioLine');
  let data = cache.get(sample);
  if (!data || script !== data.script || self !== data.self || data.picker !== picker) {
    const messages = sampleMessages(script);
    data = { script, self, messages, picker };
    cache.set(sample, data);
    if (picker) {
      picker.replaceChildren(new Option('Otomatik seç', ''));
      messages.forEach((m, i) => picker.add(new Option(`${m.who} · ${m.text.slice(0, 65)}`, String(i))));
    }
  }
  const messages = data.messages;
  const chosen = picker?.value ? messages[Number(picker.value)] : null;
  const get = out => chosen && state.isSelf(chosen.who) === out ? chosen :
    messages.find(m => state.isSelf(m.who) === out && m.text.length >= 38) ||
    messages.find(m => state.isSelf(m.who) === out);
  const incoming = get(false);
  const outgoing = get(true);
  sample.querySelector('.task-sample-in strong').textContent = incoming?.who || 'Örnek';
  sample.querySelector('.task-sample-in span').textContent = incoming?.text || 'Bu akşam sahilde buluşmak için saat kaç uygun olur?';
  sample.querySelector('.task-sample-out span').textContent = outgoing?.text || 'Yedide oradayım.';
  const chat = sample.querySelector('.task-sample-chat');
  chat.classList.toggle('chosen-out', Boolean(chosen && state.isSelf(chosen.who)));
  if (chat.dataset.line !== picker?.value) { chat.scrollTop = 0; chat.dataset.line = picker?.value || ''; }
  const title = state.get('group.title') || 'Sohbet';
  sample.querySelector('.studio-title span').textContent = title;
  sample.querySelector('.studio-avatar').textContent = title.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toLocaleUpperCase('tr-TR');
}

export function refreshSample(settings = state.get('settings')) {
  const sample = document.getElementById('taskAppearanceSample');
  if (!sample) return;
  sample.querySelector('.task-sample-phone').dataset.deviceProfile = normalizeDeviceProfile(settings.deviceProfile);
  const defaults = THEME_DEFAULTS[settings.theme] || THEME_DEFAULTS.dark;
  const style = sample.style;
  const preset = settings.wallpaperPreset;
  const wallpaper = WALLPAPER_PRESETS[preset] || WALLPAPER_PRESETS.default;
  const values = {
    text: settings.theme === 'light' ? '#111b21' : '#e9edef',
    header: settings.headerColor || defaults.headerColor,
    'header-text': settings.headerTextColor || defaults.headerTextColor,
    icon: settings.headerIconColor || defaults.headerIconColor,
    in: settings.bubbleInColor || defaults.bubbleInColor,
    out: settings.bubbleOutColor || defaults.bubbleOutColor,
    font: settings.chatFontSize + 'px', 'line-height': settings.chatLineHeight,
    width: settings.bubbleSize + '%', padding: Math.max(4, settings.bubblePaddingY - 4) + 'px',
    'padding-bottom': Math.max(6, settings.bubblePaddingY - 2) + 'px',
    wallpaper: preset === 'custom-color' ? settings.wallpaperColor : wallpaper.background,
    status: statusBackground(settings),
    height: settings.statusBarHeight + 'px', size: settings.statusBarFontSize + 'px',
    scale: settings.statusBarIconScale,
    ink: statusInk(settings),
  };
  for (const [key, value] of Object.entries(values)) style.setProperty('--sample-' + key, value);
  const chat = sample.querySelector('.task-sample-chat');
  const image = preset === 'custom-image' && settings.wallpaperImageDataUrl;
  chat.style.backgroundSize = image ? 'auto, cover' : wallpaper.size || 'auto';
  chat.style.backgroundBlendMode = image ? 'normal' : wallpaper.blend || 'normal';
  if (image) chat.style.backgroundImage = `linear-gradient(180deg, rgba(7,12,16,.48), rgba(7,12,16,.34)), url(${JSON.stringify(image)})`;
  else chat.style.removeProperty('background-image');
  sample.querySelector('.task-sample-clock').textContent = settings.statusTimeOverride || nowTime();
  sample.querySelector('.studio-operator').textContent = settings.operatorName || 'Turkcell';
  const battery = sample.querySelector('.battery');
  const level = Math.round(settings.batteryPercent * settings.batteryHealth / 100);
  battery.querySelector('span').textContent = settings.batteryPercent + '%';
  battery.hidden = !settings.batteryVisible;
  battery.classList.toggle('low', level <= 20);
  battery.querySelector('.battery-fill').style.setProperty('--battery-level', level / 100);
  const subtitle = sample.querySelector('.studio-title small');
  subtitle.textContent = settings.showMembers ? memberNames() : state.get('group.subtitle') || '';
  updateSampleText(sample);
}
