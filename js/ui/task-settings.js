import { createAppearanceSample, refreshSample } from './appearance-sample.js';
import { state } from '../state.js';
import { DEFAULT_STATE } from '../config.js';
import { ADVANCED_SECTIONS } from './menu-model.js';
import { resetTypography } from '../phone/typography.js';

export const PLAYBACK_PRESETS = Object.freeze([
  { id: 'slow', label: 'Yavaş', speed: 1500, jitter: 250 },
  { id: 'natural', label: 'Doğal', speed: 900, jitter: 250 },
  { id: 'fast', label: 'Hızlı', speed: 400, jitter: 100 },
]);

export function playbackPresetFor(speed, jitter) {
  return PLAYBACK_PRESETS.find(p => p.speed === Number(speed) && p.jitter === Number(jitter))?.id || 'custom';
}

const byId = id => document.getElementById(id);
const field = id => byId(id)?.closest('.form-group, .range-row, .checkbox-row');

function title(id, label) {
  const element = byId(id)?.querySelector('.accordion-title');
  if (element) element.textContent = label;
}

function label(id, text) {
  const element = document.querySelector(`label[for="${id}"]`);
  if (element) element.textContent = text;
}

function disclosure(parent, key) {
  if (!parent) return null;
  const id = `taskAdvanced-${key}`;
  if (byId(id)) return byId(id);
  const details = document.createElement('details');
  details.id = id;
  details.className = 'task-advanced';
  details.dataset.advancedSection = key;
  const summary = document.createElement('summary');
  summary.textContent = 'Gelişmiş';
  summary.setAttribute('aria-label', `Gelişmiş: ${ADVANCED_SECTIONS[key] || key}`);
  details.append(summary);
  parent.append(details);
  return details;
}

function move(id, target) {
  const node = byId(id);
  if (node && target && !node.contains(target)) target.append(node);
  return node;
}

function moveFields(ids, target) {
  if (target) ids.forEach(id => { const node = field(id); if (node) target.append(node); });
}

function body(id) { return byId(id)?.querySelector('.accordion-body'); }

function summaryValue(id, text) {
  const summary = byId(id)?.querySelector(':scope > summary');
  if (!summary) return;
  let value = summary.querySelector('.task-setting-value');
  if (!value) {
    value = document.createElement('span');
    value.className = 'task-setting-value';
    summary.append(value);
  }
  value.textContent = text;
}

function createPlayback(conversation) {
  const speed = byId('speed');
  const jitter = byId('jitter');
  if (!conversation || !speed || !jitter) return;
  // Advanced duration inputs accept exact milliseconds, including imported custom values.
  speed.step = '1';
  jitter.step = '1';
  const section = document.createElement('details');
  section.id = 'taskPlayback';
  section.className = 'accordion';
  section.innerHTML = '<summary class="accordion-header"><span class="accordion-title">Oynatma</span></summary><div class="accordion-body"><label for="playbackPreset">Konuşma hızı</label><select id="playbackPreset"></select></div>';
  conversation.append(section);
  const select = byId('playbackPreset');
  [...PLAYBACK_PRESETS, { id: 'custom', label: 'Özel' }].forEach(preset => {
    const option = document.createElement('option');
    option.value = preset.id;
    option.textContent = preset.label;
    select.append(option);
  });
  moveFields(['speed', 'jitter'], disclosure(body('taskPlayback'), 'playback'));
  label('speed', 'Mesajlar arası süre (ms)');
  label('jitter', 'Sahneye özgü gecikme değişimi (ms)');
  select.addEventListener('change', () => {
    const preset = PLAYBACK_PRESETS.find(item => item.id === select.value);
    if (!preset) {
      byId('taskAdvanced-playback').open = true;
      speed.focus();
      return;
    }
    speed.value = preset.speed;
    jitter.value = preset.jitter;
    // One notification exposes a consistent pair to autosave and subscribers.
    state.set('player.speed', preset.speed, true);
    state.set('player.jitter', preset.jitter);
  });
  [speed, jitter].forEach(input => input.addEventListener('input', () => {
    if (input.value !== '' && input.checkValidity()) state.set(`player.${input.id}`, Number(input.value));
  }));
}

/** Move the existing controls, never clone them: bound handlers and unfinished forms survive. */
export function initTaskSettings({ onPreview, onNavigate } = {}) {
  const appearance = byId('settings');
  if (!appearance || appearance.dataset.taskSettingsReady) return () => {};
  appearance.dataset.taskSettingsReady = 'true';
  const conversation = byId('script');
  const project = byId('project');
  const help = byId('help');

  createPlayback(conversation);
  move('groupInfoAccordion', conversation);
  byId('groupInfoAccordion')?.removeAttribute('data-preparation-step');
  title('groupInfoAccordion', 'Sohbet bilgileri');
  label('groupTitle', 'Sohbet adı');
  label('groupSubtitle', 'Alt bilgi');
  moveFields(['dayLabel'], disclosure(body('groupInfoAccordion'), 'chat'));
  moveFields(['pAvatar'], disclosure(body('personFormAccordion'), 'people'));
  label('pAvatar', 'Fotoğraf bağlantısı');
  label('pAvatarFile', 'Kişi fotoğrafı');

  move('settingsTicksAccordion', conversation);
  move('settingsMessageTimesAccordion', conversation);
  title('settingsTicksAccordion', 'Mesaj seçenekleri');
  title('settingsMessageTimesAccordion', 'Mesaj saatleri');
  move('autoTimeSection', disclosure(body('settingsMessageTimesAccordion'), 'messages'));
  title('settingsTypographyAccordion', 'Yazı ve balonlar');
  label('bubblePaddingYControl', 'Balon iç boşluğu');
  moveFields(['lineHeightControl', 'bubbleSizeControl', 'bubblePaddingYControl'], disclosure(body('settingsTypographyAccordion'), 'typography'));
  const typography = body('settingsTypographyAccordion');
  if (typography) {
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.id = 'taskResetTypography';
    reset.className = 'secondary';
    reset.textContent = 'Yazı ve balon ölçülerini sıfırla';
    typography.append(reset);
    reset.addEventListener('click', () => {
      resetTypography();
      const values = { fontSizeControl: DEFAULT_STATE.chatFontSize, lineHeightControl: DEFAULT_STATE.chatLineHeight, bubbleSizeControl: DEFAULT_STATE.bubbleSize, bubblePaddingYControl: DEFAULT_STATE.bubblePaddingY };
      Object.entries(values).forEach(([id, value]) => {
        const input = byId(id);
        if (input) { input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); }
      });
    });
  }
  const appearanceAdvanced = disclosure(appearance, 'appearance');
  move('settingsHeaderAccordion', appearanceAdvanced);
  move('settingsBubblesAccordion', appearanceAdvanced);
  // The status bar remains a first-level task, not buried with custom colours.
  move('settingsStatusBarAccordion', appearance);
  title('settingsStatusBarAccordion', 'Telefon üst çubuğu');
  const statusAdvanced = disclosure(body('settingsStatusBarAccordion'), 'statusbar');
  moveFields(['operatorNameInput', 'batteryHealthInput', 'statusBarHeightControl', 'statusBarFontSizeControl', 'statusBarIconScaleControl', 'statusBarColorInput', 'statusBarTextColorInput'], statusAdvanced);
  move('resetStatusBarColorBtn', statusAdvanced);
  label('batteryPercentInput', 'Pil yüzdesi');
  label('batteryHealthInput', 'Pil sağlığı (%)');
  label('statusBarHeightControl', 'Üst çubuk yüksekliği');
  if (byId('resetStatusBarColorBtn')) byId('resetStatusBarColorBtn').textContent = 'Üst çubuk rengini sıfırla';

  move('settingsScenesAccordion', project);
  title('settingsScenesAccordion', 'Kayıtlı Projeler');
  label('sceneNameInput', 'Proje adı');
  label('sceneSearchInput', 'Proje ara');
  if (byId('sceneNameInput')) byId('sceneNameInput').placeholder = 'Proje adı girin…';
  byId('sceneCategoryInput')?.setAttribute('aria-label', 'Proje kategorisi');
  const json = byId('peopleJson')?.closest('details');
  if (json && project) disclosure(project, 'project').append(json);
  move('settingsHelpAccordion', help);
  title('settingsHelpAccordion', 'İlk kullanım rehberi');
  const helpAdvanced = disclosure(help, 'help');
  move('commandHelpAccordion', helpAdvanced);
  move('settingsAnalyticsAccordion', helpAdvanced);
  if (help) {
    const guide = document.createElement('ol');
    guide.className = 'task-quick-guide';
    [
      ['group', 'Kişiler: Konuşacak kişileri ekle ve kendini seç.'],
      [null, 'Telefon: Sohbeti aç, avatarına dokunarak göndereni seç ve mesajını gönder. Yazma araçları (mobilde) üzerinden Senaryoya ekle veya geçici Canlı deneme modunu seç. Balona basılı tutarak mesajı düzenle.'],
      ['script', 'Konuşma: Mesaj Ekle ile akışı düzenle ve Oynat ile önizle.'],
      ['settings', 'Görünüm: Temayı, balonları ve telefon saatini düzenle.'],
      ['project', 'Proje: Üstteki ✓, bu cihazda kaydedildi demektir. Proje Dosyasını İndir ile düzenlenebilir yedeğini kaydet.'],
      [null, 'Çıktı Al: Ekranı, tüm sohbeti veya mesaj aralığını PNG olarak indir; Video deneyi ile ilk 15 saniyeyi desteklenen biçimde kaydet. Tam ekran ile kayıt görünümüne geç; çıkmak için saate çift dokun veya Esc tuşuna bas.'],
    ].forEach(([panel, text]) => {
      const item = document.createElement('li');
      if (panel && onNavigate) {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'secondary'; button.textContent = text;
        button.addEventListener('click', () => onNavigate(panel));
        item.append(button);
      } else item.textContent = text;
      guide.append(item);
    });
    help.prepend(guide);
  }
  createAppearanceSample(appearance, onPreview);
  // Empty grids/dividers left behind by moving controls should not become blank sections.
  document.querySelectorAll('#settings .form-grid, #script .form-grid, #group .form-grid').forEach(grid => {
    if (!grid.querySelector('input, select, textarea, button')) grid.remove();
  });
  byId('settingsStatusBarAccordion')?.querySelectorAll('.divider').forEach(divider => divider.remove());
  document.querySelectorAll('#settings > .panel-group, #group > .panel-group').forEach(section => {
    if (!section.querySelector('details, input, select, textarea, button')) section.remove();
  });

  const refresh = path => {
    if (path && !/^(settings|messageTimes|group|conversations|selfName|player\.(speed|jitter|script))($|\.)/.test(path)) return;
    const settings = state.get('settings');
    summaryValue('settingsTypographyAccordion', `${settings.chatFontSize} px`);
    summaryValue('settingsThemeAccordion', settings.theme === 'light' ? 'Açık' : 'Koyu');
    summaryValue('settingsTicksAccordion', { sent: 'Gönderildi', delivered: 'İletildi', read: 'Okundu' }[settings.tickStatus] || 'Okundu');
    summaryValue('settingsMessageTimesAccordion', state.get('messageTimes.auto') ? 'Otomatik' : 'Tek tek düzenle');
    summaryValue('settingsStatusBarAccordion', `${settings.statusTimeOverride || 'Gerçek saat'} · ${settings.batteryVisible ? `%${settings.batteryPercent} pil` : 'Pil gizli'}`);
    summaryValue('groupInfoAccordion', state.get('group.title') || 'Sohbet');
    const select = byId('playbackPreset');
    if (select) {
      select.value = playbackPresetFor(state.get('player.speed'), state.get('player.jitter'));
      summaryValue('taskPlayback', select.selectedOptions[0]?.textContent || 'Özel');
      ['speed', 'jitter'].forEach(id => {
        const input = byId(id);
        if (input && document.activeElement !== input) input.value = state.get(`player.${id}`);
      });
    }
    const wallpaper = byId('wallpaperPreset');
    if (wallpaper) {
      wallpaper.value = settings.wallpaperPreset;
      summaryValue('settingsWallpaperAccordion', wallpaper.selectedOptions[0]?.textContent || 'Özel');
    }
    if (field('wallpaperColor')) field('wallpaperColor').hidden = settings.wallpaperPreset !== 'custom-color';
    if (field('wallpaperImageFile')) field('wallpaperImageFile').hidden = settings.wallpaperPreset !== 'custom-image';
    if (!appearance.classList.contains('studio') || appearance.classList.contains('active')) refreshSample();
  };
  // Seçim alanları input → change sırasıyla çalışır. Değerleri yalnızca
  // model değiştikten sonra geri yaz, yeni seçimi eski değerle ezme.
  const unsubscribe = state.subscribe(refresh);
  refresh();
  return unsubscribe;
}
