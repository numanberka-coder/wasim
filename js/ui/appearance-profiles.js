import { switchPhoneTheme } from '../phone/theme.js';
import { DEFAULT_STATE, THEME_DEFAULTS, WALLPAPER_PRESETS } from '../config.js';
import { statusBackground, statusInk } from '../contrast.js';
import { DEVICE_PROFILES, getDeviceProfile, normalizeDeviceProfile } from '../phone/device-profiles.js';
import { nowTime } from '../utils.js';
import { sanitizeReferencePatch } from '../features/reference-profile.js';
import { openReferenceProfileWizard } from './reference-profile-wizard.js';

const KEY = 'wa_sim_appearance_profiles_v1';
const PERSONAL = 'Kendi telefonum';
const REFERENCE = 'reference';
const nameKey = name => name.trim().normalize('NFC').toLocaleLowerCase('tr-TR');

// Saklanan kişisel profiller tema, renk ve ölçüleri taşır. Operatör, tarih,
// pil değerleri, katılımcılar ve diğer sahne bilgileri görünümden bağımsızdır.
const limits = {
  chatFontSize: [12, 18], chatLineHeight: [1.2, 1.6], bubbleSize: [70, 90], bubblePaddingY: [8, 14],
  statusBarHeight: [24, 48], statusBarFontSize: [10, 16], statusBarIconScale: [0.8, 1.5],
};
const colors = ['headerColor', 'headerTextColor', 'headerIconColor', 'bubbleInColor', 'bubbleOutColor', 'statusBarColor', 'statusBarTextColor', 'wallpaperColor'];

function snapshot(input) {
  const result = { deviceProfile: normalizeDeviceProfile(input.deviceProfile), statusBarTextColor: null };
  for (const [key, [min, max]] of Object.entries(limits)) {
    if (Number.isFinite(input[key])) result[key] = Math.max(min, Math.min(max, input[key]));
  }
  for (const key of colors) {
    if (input[key] === null || /^#[a-f0-9]{6}$/i.test(input[key])) result[key] = input[key];
  }
  if (['dark', 'light'].includes(input.theme)) result.theme = input.theme;
  const preset = input.wallpaperPreset;
  if (Object.hasOwn(WALLPAPER_PRESETS, preset) || preset === 'custom-color' || preset === 'custom-image') {
    result.wallpaperPreset = preset;
    // Etkin olmayan eski görselleri her profile kopyalama.
    result.wallpaperImageDataUrl = preset === 'custom-image' && /^data:image\//i.test(input.wallpaperImageDataUrl)
      ? input.wallpaperImageDataUrl : null;
  }
  return result;
}

const presets = DEVICE_PROFILES;

// Küçük karşılaştırma kartları gerçek sahneye hiç dokunmaz. Aynı örnek metin,
// sahne bilgileri ve renklerle sadece aday ölçüleri/biçimini gösterir.
function miniature(card, settings, clock) {
  const profile = getDeviceProfile(settings.deviceProfile);
  const s = { ...DEFAULT_STATE, ...settings };
  const defaults = THEME_DEFAULTS[s.theme] || THEME_DEFAULTS.dark;
  const color = s.theme === 'light' ? '#111b21' : '#e9edef';
  const preset = WALLPAPER_PRESETS[s.wallpaperPreset] || WALLPAPER_PRESETS.default;
  const screen = card.querySelector('.profile-mini');
  card.dataset.deviceProfile = profile.id;
  card.dataset.theme = s.theme;
  const values = {
    status: statusBackground(s), ink: statusInk(s),
    header: s.headerColor || defaults.headerColor,
    'header-ink': s.headerTextColor || defaults.headerTextColor,
    in: s.bubbleInColor || defaults.bubbleInColor,
    out: s.bubbleOutColor || defaults.bubbleOutColor,
    text: color,
    wall: s.wallpaperPreset === 'custom-color' ? s.wallpaperColor : preset.background,
    width: s.bubbleSize + '%',
    'font': s.chatFontSize * 0.55 + 'px',
    'line-height': s.chatLineHeight,
    'padding-y': s.bubblePaddingY * .3 + 'px',
    'status-h': s.statusBarHeight * .52 + 'px',
    'status-size': s.statusBarFontSize * .55 + 'px',
    'icon-scale': s.statusBarIconScale,
    'aspect': profile.layout.width / profile.layout.height,
    'radius': profile.layout.bubbleRadius * .55 + 'px',
  };
  for (const [key, value] of Object.entries(values)) screen.style.setProperty('--profile-' + key, value);
  const chat = screen.querySelector('.profile-mini-chat');
  chat.style.backgroundSize = preset.size || 'auto';
  chat.style.backgroundBlendMode = preset.blend || 'normal';
  if (s.wallpaperPreset === 'custom-image' && /^data:image\//i.test(s.wallpaperImageDataUrl)) {
    chat.style.backgroundImage = `linear-gradient(#07101270,#07101255), url(${JSON.stringify(s.wallpaperImageDataUrl)})`;
    chat.style.backgroundSize = 'auto, cover';
    chat.style.backgroundBlendMode = 'normal';
  } else chat.style.removeProperty('background-image');
  screen.querySelector('.profile-mini-clock').textContent = clock;
  screen.querySelector('.profile-mini-operator').textContent = s.operatorName || 'Turkcell';
  const battery = screen.querySelector('.profile-mini-battery');
  battery.hidden = !s.batteryVisible;
  battery.textContent = s.batteryPercent + '%';
  const amount = Math.max(0, Math.min(100, s.batteryPercent * s.batteryHealth / 100));
  battery.style.setProperty('--profile-power', amount + '%');
  card.querySelector('.profile-mini-name').textContent = profile.name;
  const verticalRatio = (profile.layout.height / profile.layout.width * 9).toLocaleString('tr-TR', { maximumFractionDigits: 1 });
  const format = profile.id === 'web' ? 'Masaüstü 16:10' : `Dikey 9:${verticalRatio}`;
  card.querySelector('.profile-mini-measures').textContent =
    `${s.theme === 'light' ? 'Açık' : 'Koyu'} · ${format} · ${s.chatFontSize} px yazı · ${s.statusBarHeight} px üst çubuk · %${s.bubbleSize} balon`;
}

function previewCard(type, title) {
  return `<figure class="profile-card" data-${type}>
    <figcaption>${title}<strong class="profile-mini-name"></strong></figcaption>
    <div class="profile-mini-stage" aria-hidden="true">
      <div class="profile-mini">
        <div class="profile-mini-status">
          <span class="profile-mini-clock"></span><span class="profile-mini-operator"></span>
          <span class="profile-mini-signal"><i></i><i></i><i></i></span>
          <span class="profile-mini-battery"></span>
        </div>
        <div class="profile-mini-main">
          <div class="profile-mini-side"><i></i><i></i><i></i></div>
          <div class="profile-mini-conversation">
            <div class="profile-mini-header"><i></i><b>Sohbet</b></div>
            <div class="profile-mini-chat"><span>Merhaba!</span><span>Selam!</span></div>
            <div class="profile-mini-compose"></div>
          </div>
        </div>
      </div>
    </div>
    <p class="profile-mini-measures"></p>
  </figure>`;
}

export function initAppearanceProfiles(parent, { read, apply }) {
  const box = document.createElement('details');
  box.className = 'appearance-profiles';
  box.innerHTML = `
    <summary>Görünüm profilleri <span class="profile-current-name"></span></summary>
    <div class="profile-row">
      <select aria-label="Görünüm profili"></select>
      <button type="button" class="secondary" data-remove hidden>Sil</button>
    </div>
    <button type="button" class="secondary" data-reference aria-haspopup="dialog">Ekran görüntüsünden oluştur</button>
    <p class="profile-description"></p>
    <div class="profile-comparison" role="group" aria-label="Renk ve ölçü karşılaştırması">
      ${previewCard('current', 'Mevcut')}
      ${previewCard('candidate', 'Seçilen')}
    </div>
    <p class="profile-palette-note"></p>
    <p class="profile-context-note">Operatör, saat, pil ve konuşma aynı kalır.</p>
    <button type="button" data-use>Profili uygula</button>
    <p role="status"></p>
    <div class="profile-row" hidden>
      <button type="button" data-confirm></button>
      <button type="button" class="secondary" data-cancel>Vazgeç</button>
    </div>
    <div class="profile-save">
      <label>Bu cihazda kaydet
        <input type="text" maxlength="40" autocomplete="off" aria-label="Profil adı">
      </label>
      <button type="button" class="secondary" data-store>Görünümü kaydet</button>
    </div>`;
  parent.append(box);
  const el = selector => box.querySelector(selector);
  const select = el('select');
  const name = el('input');
  const status = el('[role="status"]');
  const confirm = el('[data-confirm]');
  const remove = el('[data-remove]');
  const save = el('[data-store]');
  const reference = el('[data-reference]');
  const selected = () => [...presets, ...saved][select.selectedIndex];
  let saved = [];
  let lastRead;

  function refresh() {
    const entry = selected();
    if (!entry) return;
    const current = read();
    const clock = current.statusTimeOverride || nowTime();
    miniature(el('[data-current]'), current, clock);
    miniature(el('[data-candidate]'), { ...switchPhoneTheme(current, entry.settings.theme), ...entry.settings }, clock);
    el('.profile-current-name').textContent = getDeviceProfile(current.deviceProfile).name;
    if (entry.kind === REFERENCE) {
      el('[data-candidate] .profile-mini-name').textContent = entry.name;
      el('.profile-description').textContent = 'Ekran görüntüsünden kaydettiğiniz kişisel profil.';
      el('.profile-palette-note').textContent = 'Yalnızca onayladığınız ayarlar uygulanır. Diğer ayarlar korunur.';
    } else {
      el('.profile-description').textContent = (entry.description || 'Bu tarayıcıda kaydettiğiniz görünüm.') +
        (entry.settings.deviceProfile === 'web' ? ' Dar ekranda tek sohbet sütunu kullanılır.' : '');
      el('.profile-palette-note').textContent = presets.includes(entry)
        ? 'Mevcut tema ve özel renkler korunur.'
        : 'Kayıtlı tema, renkler ve duvar kâğıdı kullanılır.';
    }
  }

  function message(text = '') {
    status.textContent = text;
    confirm.parentElement.hidden = true;
    confirm.onclick = null;
  }

  function populate(index = 0) {
    select.replaceChildren();
    for (const [label, entries] of [['Cihaz stilleri', presets], ['Bu cihazda', saved]]) {
      if (!entries.length) continue;
      const group = document.createElement('optgroup');
      group.label = label;
      entries.forEach((item, i) => group.append(new Option(item.name, item.id || 'saved:' + i)));
      select.append(group);
    }
    select.selectedIndex = index;
    syncSelection();
  }

  function syncSelection() {
    message();
    remove.hidden = select.selectedIndex < presets.length;
    name.value = remove.hidden ? PERSONAL : selected()?.name || PERSONAL;
    refresh();
  }

  function fail(reason) {
    message(reason);
    return reason;
  }

  function persist(next, index, result, { focus = true } = {}) {
    try {
      // Başka bir sekmenin son kaydını eski listeyle ezme.
      if (localStorage.getItem(KEY) !== lastRead) {
        return fail('Profiller başka bir sekmede değişti. Kaydetmeden önce sayfayı yenileyin.');
      }
      const updated = JSON.stringify(next);
      localStorage.setItem(KEY, updated);
      lastRead = updated;
    } catch {
      return fail('Değişiklik kaydedilemedi. Cihazdaki boş alanı ve tarayıcı izinlerini kontrol edin.');
    }
    saved = next;
    populate(index);
    message(result);
    if (focus) select.focus();
    return true;
  }

  // Kaynak görselden yalnızca kullanıcı tarafından onaylanmış ayar yaması
  // kaydolur; mevcut sahnenin tam görünümünü, görseli veya örnek bölgeleri almaz.
  function saveReference(rawName, patch) {
    if (reference.disabled) return fail('Kayıtlı profiller okunamadı. Sayfayı yenileyip tekrar deneyin.');
    const label = typeof rawName === 'string' ? rawName.trim().normalize('NFC') : '';
    if (!label || label.length > 40) return fail('1–40 karakter arasında bir profil adı girin.');
    if ([...presets, ...saved].some(p => nameKey(p.name) === nameKey(label))) {
      return fail('Bu profil adı zaten kullanılıyor. Başka bir ad seçin.');
    }
    const settings = sanitizeReferencePatch(patch);
    if (Object.keys(settings).length === 0) return fail('En az bir geçerli görünüm ayarını onaylayın.');
    const entry = { name: label, kind: REFERENCE, settings };
    return persist([...saved, entry], presets.length + saved.length,
      label + ' kaydedildi. Uygulamadan önce karşılaştırabilirsiniz.', { focus: false });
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
  box.addEventListener('toggle', refresh);
  name.oninput = () => message();
  name.onfocus = () => name.select();
  el('[data-cancel]').onclick = () => { message(); select.focus(); };
  reference.onclick = () => openReferenceProfileWizard({ save: saveReference });
  el('[data-use]').onclick = () => {
    const entry = selected();
    if (!entry) return;
    apply({ ...entry.settings });
    refresh();
    message(entry.name + ' uygulandı. Değişikliği Geri al ile kaldırabilirsiniz.');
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
      if (next[index].kind === REFERENCE) {
        message('Bu ad ekran görüntüsünden oluşturulmuş bir profile ait. Başka bir ad seçin.');
        name.focus();
        return;
      }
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
      if (item.kind === REFERENCE) {
        const settings = sanitizeReferencePatch(item.settings);
        if (!Object.keys(settings).length) throw new Error();
        return { name: item.name, kind: REFERENCE, settings };
      }
      return { name: item.name, settings: snapshot(item.settings) };
    });
    populate(presets.findIndex(item => item.id === normalizeDeviceProfile(read().deviceProfile)));
  } catch {
    populate(presets.findIndex(item => item.id === normalizeDeviceProfile(read().deviceProfile)));
    save.disabled = true;
    reference.disabled = true;
    message('Kayıtlı profiller okunamadı. Hazır profilleri kullanabilirsiniz.');
  }
  return { refresh, saveReference };
}
