import { DEFAULT_STATE, THEME_DEFAULTS, WALLPAPER_PRESETS } from '../config.js';

const KEY = 'wa_sim_appearance_profiles_v1';
const PERSONAL = 'Kendi telefonum';
const nameKey = name => name.trim().normalize('NFC').toLocaleLowerCase('tr-TR');

// Profil yalnızca görünümü taşır. Konuşma, zaman çizelgesi ve tik durumu projede kalır.
const limits = {
  chatFontSize: [12, 18], chatLineHeight: [1.2, 1.6], bubbleSize: [70, 90], bubblePaddingY: [8, 14],
  statusBarHeight: [24, 48], statusBarFontSize: [10, 16], statusBarIconScale: [0.8, 1.5],
  batteryPercent: [0, 100], batteryHealth: [0, 100],
};
const colors = ['headerColor', 'headerTextColor', 'headerIconColor', 'bubbleInColor', 'bubbleOutColor', 'statusBarColor', 'statusBarTextColor', 'wallpaperColor'];

function snapshot(input) {
  const result = { statusBarTextColor: null };
  for (const [key, [min, max]] of Object.entries(limits)) {
    if (Number.isFinite(input[key])) result[key] = Math.max(min, Math.min(max, input[key]));
  }
  for (const key of colors) {
    if (input[key] === null || /^#[a-f0-9]{6}$/i.test(input[key])) result[key] = input[key];
  }
  if (['dark', 'light'].includes(input.theme)) result.theme = input.theme;
  if (typeof input.showMembers === 'boolean') result.showMembers = input.showMembers;
  if (typeof input.batteryVisible === 'boolean') result.batteryVisible = input.batteryVisible;
  result.operatorName = typeof input.operatorName === 'string' ? input.operatorName : 'Turkcell';
  if (input.statusTimeOverride === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(input.statusTimeOverride)) {
    result.statusTimeOverride = input.statusTimeOverride;
  }
  const preset = input.wallpaperPreset;
  if (Object.hasOwn(WALLPAPER_PRESETS, preset) || preset === 'custom-color' || preset === 'custom-image') {
    result.wallpaperPreset = preset;
    // Etkin olmayan eski görselleri her profile kopyalama.
    result.wallpaperImageDataUrl = preset === 'custom-image' && /^data:image\//i.test(input.wallpaperImageDataUrl)
      ? input.wallpaperImageDataUrl : null;
  }
  return result;
}

function android(theme) {
  const { headerColor, wallpaperColor, wallpaperPreset } = THEME_DEFAULTS[theme];
  // Hazır stiller sahne için belirlenen saat, operatör ve pil düzeyini korur.
  const { chatFontSize, chatLineHeight, bubbleSize, bubblePaddingY, statusBarHeight,
    statusBarFontSize, statusBarIconScale } = DEFAULT_STATE;
  return { theme, headerColor, wallpaperColor, wallpaperPreset, wallpaperImageDataUrl: null,
    chatFontSize, chatLineHeight, bubbleSize, bubblePaddingY, statusBarHeight, statusBarFontSize,
    statusBarIconScale, headerTextColor: null, headerIconColor: null, statusBarColor: null, statusBarTextColor: null,
    bubbleInColor: null, bubbleOutColor: null };
}

const presets = [
  { name: 'Android Koyu', settings: android('dark') },
  { name: 'Android Açık', settings: android('light') },
  { name: 'iOS tarzı', settings: {
    ...android('light'), chatFontSize: 16, bubbleSize: 81, chatLineHeight: 1.3,
    statusBarHeight: 40, statusBarFontSize: 13, statusBarIconScale: 1.1,
    headerColor: '#202125', headerIconColor: '#62b0ff', bubbleOutColor: '#d9fdd3', wallpaperPreset: 'light-plain',
  } },
];

export function initAppearanceProfiles(parent, { read, apply }) {
  const box = document.createElement('details');
  box.className = 'appearance-profiles';
  box.innerHTML = `
    <summary>Görünüm profilleri</summary>
    <div class="profile-row">
      <select aria-label="Görünüm profili"></select>
      <button type="button" data-use>Uygula</button>
      <button type="button" class="secondary" data-remove hidden>Sil</button>
    </div>
    <label>Bu cihazda kaydet
      <input type="text" maxlength="40" autocomplete="off" aria-label="Profil adı">
    </label>
    <button type="button" class="secondary" data-store>Görünümü kaydet</button>
    <p role="status"></p>
    <div class="profile-row" hidden>
      <button type="button" data-confirm></button>
      <button type="button" class="secondary" data-cancel>Vazgeç</button>
    </div>`;
  parent.append(box);
  const el = selector => box.querySelector(selector);
  const select = el('select');
  const name = el('input');
  const status = el('[role="status"]');
  const confirm = el('[data-confirm]');
  const remove = el('[data-remove]');
  const save = el('[data-store]');
  const selected = () => [...presets, ...saved][select.selectedIndex];
  let saved = [];
  let lastRead;

  function message(text = '') {
    status.textContent = text;
    confirm.parentElement.hidden = true;
    confirm.onclick = null;
  }

  function populate(index = 0) {
    select.replaceChildren();
    for (const [label, entries] of [['Hazır', presets], ['Bu cihazda', saved]]) {
      if (!entries.length) continue;
      const group = document.createElement('optgroup');
      group.label = label;
      entries.forEach(item => group.append(new Option(item.name)));
      select.append(group);
    }
    select.selectedIndex = index;
    syncSelection();
  }

  function syncSelection() {
    message();
    remove.hidden = select.selectedIndex < presets.length;
    name.value = remove.hidden ? PERSONAL : selected().name;
  }

  function persist(next, index, result) {
    try {
      // Başka bir sekmenin son kaydını eski listeyle ezme.
      if (localStorage.getItem(KEY) !== lastRead) {
        message('Profiller başka bir sekmede değişti. Kaydetmeden önce sayfayı yenileyin.');
        return;
      }
      const updated = JSON.stringify(next);
      localStorage.setItem(KEY, updated);
      lastRead = updated;
    } catch {
      message('Değişiklik kaydedilemedi. Cihazdaki boş alanı ve tarayıcı izinlerini kontrol edin.');
      return;
    }
    saved = next;
    populate(index);
    message(result);
    select.focus();
  }

  function ask(question, label, action) {
    message(question);
    confirm.textContent = label;
    confirm.classList.toggle('danger', label === 'Profili sil');
    confirm.parentElement.hidden = false;
    confirm.onclick = action;
    el('[data-cancel]').focus();
  }

  select.onchange = syncSelection;
  name.oninput = () => message();
  name.onfocus = () => name.select();
  el('[data-cancel]').onclick = () => { message(); select.focus(); };
  el('[data-use]').onclick = () => {
    const entry = selected();
    apply({ ...entry.settings });
    message(entry.name + ' uygulandı.');
  };
  save.onclick = () => {
    const label = name.value.trim();
    if (!label) { message('Bir profil adı girin.'); name.focus(); return; }
    if (presets.some(p => nameKey(p.name) === nameKey(label))) {
      message('Bu ad hazır bir profile ait. Başka bir ad seçin.');
      return;
    }
    const entry = { name: label, settings: snapshot(read()) };
    const next = [...saved];
    const index = next.findIndex(p => nameKey(p.name) === nameKey(label));
    if (index === -1) {
      next.push(entry);
      persist(next, presets.length + saved.length, label + ' kaydedildi.');
    } else {
      next[index] = entry;
      ask('“' + label + '” yeni ayarlarla güncellensin mi?', 'Güncelle',
        () => persist(next, presets.length + index, label + ' güncellendi.'));
    }
  };
  remove.onclick = () => {
    const entry = selected();
    if (!saved.includes(entry)) return;
    ask('“' + entry.name + '” bu cihazdan silinsin mi?', 'Profili sil',
      () => persist(saved.filter(item => item !== entry), 0, 'Profil silindi.'));
  };

  try {
    lastRead = localStorage.getItem(KEY);
    const data = JSON.parse(lastRead ?? '[]');
    saved = data.map(item => {
      if (!item.name?.trim() || !item.settings || typeof item.settings !== 'object') throw new Error();
      return { name: item.name, settings: snapshot(item.settings) };
    });
    populate();
  } catch {
    populate();
    save.disabled = true;
    message('Kayıtlı profiller okunamadı. Hazır profilleri kullanabilirsiniz.');
  }
}
