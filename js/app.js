/* ========================================
   APP - Main Application Entry Point
   ======================================== */

// Utils & Config
import { $, escapeHtml, isValidUrl, nowTime, readFileAsDataURL, clamp, Logger, createElement } from './utils.js';
import { CONFIG, THEME_DEFAULTS, DEFAULT_PEOPLE, DEFAULT_SCRIPT, SCRIPT_TEMPLATES } from './config.js';
import { state } from './state.js';
import { storage, sceneManager, analyticsManager, initAutoSave, SCENE_CATEGORIES } from './storage.js';


// UI Modules
import { showToast, showSuccess, showError } from './ui/toast.js';
import { initTabs } from './ui/tabs.js';
import { initWorkspaceShell, navigateWorkspace, initConversationDock } from './ui/workspace-shell.js';
import { initRecordingView, toggleRecordingView, isRecordingViewActive } from './ui/recording-view.js';
import { previewAppearance } from './ui/appearance-preview.js';
import { initStudio, toggleEditorTheme } from './ui/appearance-studio.js';
import { initTaskSettings } from './ui/task-settings.js';
import { initProjectFeedback, migrateAdvancedPreferences } from './ui/project-feedback.js';
import { initAccordions } from './ui/accordion.js';
import { initForms } from './ui/forms.js';
import { markInvalid, clearInvalid, showHint } from './ui/validation.js';
import { initMobile, registerMobileCallback, returnToPreview } from './ui/mobile.js';
import { initHighlight, SyntaxHighlight } from './ui/highlight.js';
import { initUiIcons } from './ui/ui-icons.js';
import { openModal, confirmModal } from './ui/modal.js';
import { openImageExport } from './ui/export-dialog.js';
import { openTimelineEditor } from './ui/timeline-editor.js';
import { openCharacterBehaviorDialog } from './ui/character-behavior-dialog.js';
import { getCharacterBehaviorContext, prepareCharacterBehaviorPreview, applyCharacterBehaviorPreview } from './features/character-behavior-transaction.js';
import { surfaceManager } from './ui/surface-manager.js';
import { runUndoable, setRestoreHook, undoLast, redoLast } from './features/history.js';

// Phone Modules
import { normalizeDeviceProfile } from './phone/device-profiles.js';
import { syncDeviceLayout } from './phone/device-layout.js';
import { syncHeader, applyTheme, setTheme, setHeaderColor, setHeaderTextColor, setHeaderIconColor, setBubbleOutColor, setBubbleInColor, resetBubbleColors, setGroupPhotoData, clearGroupPhoto } from './phone/header.js';
import { updateStatusBar, applyBatterySettings, applyStatusBarLayout, initStatusBar, setStatusTime, setOperatorName, setBatteryPercent, setBatteryHealth, setBatteryVisible, setStatusBarHeight, setStatusBarFontSize, setStatusBarIconScale, setStatusBarColor } from './phone/statusbar.js';
import { initPhoneShell, showPhoneChatDetail, stopPhoneMotion } from './phone/app-shell.js';
import { initMessageEditor } from './phone/message-editor.js';
import { applyWallpaper, setWallpaperPreset, setWallpaperColor, setWallpaperImage, clearWallpaper } from './phone/wallpaper.js';
import { applyAllTypography, setFontSize, setLineHeight, setBubbleSize, setBubblePaddingY } from './phone/typography.js';
import { addMessage, clearChat, rebuildChat, updateAllTicks, regenerateMessageTimes, updateMessageTimesInDOM, scrollToBottom } from './phone/messages.js';


// Feature Modules
import { renderPeopleList, refreshManualSenderOptions, savePerson, deletePerson, clearPersonForm, clearPersonAvatar, applyPeopleFromJson, refreshPeopleJson } from './features/people.js';
import { loadScript, play, pause, step, reset, initPlayer, seekPlayback, getPlaybackTimeline, getPlaybackPosition } from './features/player.js';
import { initInteractive } from './features/interactive-engine.js';
import { initScriptTools } from './features/script-builder.js';
import { initAutocomplete } from './features/autocomplete.js';

const APP_MODE_KEY = 'wa_sim_app_mode';
const ONBOARDING_KEY = 'wa_sim_onboarding_seen_v1';
const ONBOARDING_SURFACE_ID = 'onboarding';
const GOAL_KEY = 'wa_sim_onboarding_goals_v1';
const ANALYTICS_SUMMARY_DAYS = 7;
const ONBOARDING_STATUS_TEXT = {
  not_started: 'Başlamadı',
  in_progress: 'Yarım kaldı',
  skipped: 'Geçildi',
  completed: 'Tamamlandı',
};

function safeStorageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function safeStorageRemove(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // no-op
  }
}

/**
 * Initialize application
 */
function init() {
  Logger.info('🚀 Initializing WhatsApp Simulator...');

  // Load saved state or use defaults
  const hasData = storage.load();
  if (!hasData) {
    state.set('people', { ...DEFAULT_PEOPLE });
    state.set('player.script', DEFAULT_SCRIPT);
    state.set('messageTimes.baseTime', nowTime());
  }

  // Initialize UI modules
  initWorkspaceShell();
  initTabs();
  initAccordions();
  initUiIcons();
  initForms();
  initPlayer();
  initInteractive();

  // Initialize phone modules
  syncDeviceProfile();
  state.subscribe(path => {
    if (!path || path === 'settings' || path === 'settings.deviceProfile' ||
      path === 'group' || path.startsWith('group.') || path === 'conversations' || path.startsWith('conversations.')) syncDeviceProfile();
  });
  try { initStatusBar(); } catch (e) { Logger.error('initStatusBar hatası:', e); }
  try { initPhoneShell(); } catch (e) { Logger.error('initPhoneShell hatası:', e); }
  try { initMessageEditor(); } catch (e) { Logger.error('initMessageEditor hatası:', e); }
  try { applyWallpaper(); } catch (e) { Logger.error('applyWallpaper hatası:', e); }
  try { applyAllTypography(); } catch (e) { Logger.error('applyAllTypography hatası:', e); }

  // Render initial state
  try { renderPeopleList(); } catch (e) { Logger.error('renderPeopleList hatası:', e); }
  try { syncHeader(); } catch (e) { Logger.error('syncHeader hatası:', e); }
  try { rebuildChat(); } catch (e) { Logger.error('rebuildChat hatası:', e); }

  // Populate form fields
  try { populateFormFields(); } catch (e) { Logger.error('populateFormFields hatası:', e); }

  // Init script helpers after forms are ready
  try { initScriptTools(); } catch (e) { Logger.error('initScriptTools hatası:', e); }

  populateSceneCategoryOptions();

  // Apply saved theme
  const savedTheme = state.get('settings.theme') || 'dark';
  try { applyTheme(savedTheme); } catch (e) { Logger.error('applyTheme hatası:', e); }
  updateThemeButtons(savedTheme);

  // Geri Al (undo) — snapshot geri yüklendiğinde yeniden çiz + kaydet
  setRestoreHook(() => {
    applyFullState();
    renderSceneUx();
    storage.save();
  });

  // Global klavye kısayolları (Faz 3D)
  initKeyboardShortcuts();

  // Bind event handlers — KRİTİK: bu satıra ulaşılmazsa hiçbir buton çalışmaz
  bindEventHandlers();

  // Hedef sohbet seçicileri + grup formu senkronu (Basit + Pro)
  state.subscribe((path) => {
    if (!path || path === 'conversations' || path.startsWith('conversations')) {
      syncActiveConversationUI();
    } else if (path === 'group' || path.startsWith('group.')) {
      refreshTargetConversationSelects();
    }
  });
  document.querySelectorAll('[data-target-conversation]').forEach((select) => {
    select.addEventListener('change', handleTargetConversationChange);
  });
  syncActiveConversationUI();

  // Render scene list + event delegation
  initSceneListDelegation();
  renderSceneUx();

  // Initialize mobile module (Faz 8)
  initMobile();
  initRecordingView({
    beforeEnter: () => { returnToPreview(); stopPhoneMotion(); },
    onExit: () => { setPhoneScale(1); syncScaleButtons(1); },
  });
  document.addEventListener('workspace:record', togglePhoneOnlyMode);
  initConversationPlayback();
  initTaskSettings({
    onPreview: previewAppearance,
    onNavigate: (panel) => navigateWorkspace(panel === 'script' ? 'scriptEditor' : panel),
  });
  initTimeSeek();
  initConversationDock();
  initStudio(renderAppearance);
  state.subscribe(path => {
    if (path === 'settings.showMembers' || (path === 'player.script' && state.get('settings.showMembers'))) syncHeader();
  });
  initProjectFeedback();

  // Start auto-save
  initAutoSave();

  // Syntax Highlight — senaryo editörü renklendirme (Faz 18)
  initHighlight();

  // Autocomplete — senaryo editörü otomatik tamamlama (Faz 17)
  initAutocomplete();

  // Tutorial rehberleri — ilk açılış kontrolü (Faz 16)
  document.querySelectorAll('.tutorial-guide').forEach((guide) => { guide.open = false; });

  // Onboarding + Basit/Pro mod (Faz 29)
  initOnboardingAndMode();
  if (!hasData) storage.save();

  trackUsage('app_open', {
    hasSavedState: Boolean(hasData),
    mode: safeStorageGet(APP_MODE_KEY) || 'simple',
  });

  Logger.info('✅ WhatsApp Simulator ready!');
}

/**
 * Populate form fields from state
 */
function populateFormFields() {
  try {
    const group = state.get('group') || {};
    const settings = state.get('settings') || {};
    const messageTimes = state.get('messageTimes') || {};
    const player = state.get('player') || {};

    // Group fields
    setInputValue('groupTitle', group.title);
    setInputValue('groupSubtitle', group.subtitle);
    setInputValue('dayLabel', group.dayLabel);
    setInputValue('groupPhotoUrl', group.photoUrl);

    populateAppearance(settings);
    // Tick status
    const tickVal = settings.tickStatus || 'read';
    document.querySelectorAll('.tick-btn').forEach(b => {
      const isActive = b.dataset.tick === tickVal;
      b.classList.toggle('active', isActive);
      b.setAttribute('aria-pressed', String(isActive));
    });
    const activeTickBtn = document.querySelector(`.tick-btn[data-tick="${tickVal}"]`);
    if (activeTickBtn) activeTickBtn.classList.add('active');

    // Message times
    setChecked('autoMessageTimesToggle', messageTimes.auto);
    setInputValue('messageBaseTimeInput', messageTimes.baseTime || nowTime());
    setInputValue('messageIncrementInput', messageTimes.increment);
    updateMessageTimeModeUI();

    // Script
    setInputValue('scriptBox', player.script);
    setInputValue('speed', player.speed);
    setInputValue('jitter', player.jitter);

    // Syntax highlight overlay'i güncelle
    SyntaxHighlight.refresh();
  } catch (err) {
    Logger.error('Form alanları doldurulurken hata:', err);
  }
}

/**
 * Hedef sohbet seçicileri (Hazırla + Senaryo) — aktif conversation'ı seçtirir.
 * Senaryo/Satır Sırası oynatması aktif sohbete yazıldığı için bu seçici hedefi belirler.
 */
function refreshTargetConversationSelects() {
  const selects = document.querySelectorAll('[data-target-conversation]');
  if (!selects.length) return;
  const conversations = state.ensureConversations();
  selects.forEach((select) => {
    select.replaceChildren(
      ...conversations.items.map((c) => createElement('option', { value: c.id }, [
        (c.title || '').trim() || 'Sohbet',
      ])),
      createElement('option', { value: '__new__' }, ['➕ Yeni sohbet…'])
    );
    select.value = conversations.activeId;
  });
}

/** Grup Bilgileri formunu aktif sohbetin grup verisinden doldur */
function populateGroupFormFromState() {
  const group = state.get('group') || {};
  setInputValue('groupTitle', group.title);
  setInputValue('groupSubtitle', group.subtitle);
  setInputValue('dayLabel', group.dayLabel);
  setInputValue('groupPhotoUrl', group.photoUrl);
}

function syncActiveConversationUI() {
  populateGroupFormFromState();
  refreshTargetConversationSelects();
}

function handleTargetConversationChange(e) {
  const select = e.target.closest('[data-target-conversation]');
  if (!select) return;
  const value = select.value;

  if (value === '__new__') {
    const name = (window.prompt('Yeni sohbet adı:') || '').trim();
    if (!name) {
      refreshTargetConversationSelects(); // seçiciyi aktif sohbete geri al
      return;
    }
    state.addConversation({ title: name });
  } else {
    state.selectConversation(value);
  }

  // Telefon önizlemesi seçilen sohbete döner; form + seçiciler abonelik ile tazelenir.
  syncHeader();
  rebuildChat();
}

function populateAppearance(settings) {
  // Status bar
  setInputValue('statusTimeInput', settings.statusTimeOverride || '');

  setInputValue('operatorNameInput', settings.operatorName || 'Turkcell');

  // Battery
  setChecked('batteryVisible', settings.batteryVisible);
  setInputValue('batteryPercentInput', settings.batteryPercent);
  setInputValue('batteryHealthInput', settings.batteryHealth);

  // Wallpaper
  setInputValue('wallpaperPreset', settings.wallpaperPreset);
  setInputValue('wallpaperColor', settings.wallpaperColor);

  // Theme
  updateThemeButtons(settings.theme || 'dark');

  // Header color
  setInputValue('headerColorInput', settings.headerColor || THEME_DEFAULTS.dark.headerColor);

  // Header text & icon colors
  const currentTheme = settings.theme || 'dark';
  const currentThemeColors = THEME_DEFAULTS[currentTheme] || THEME_DEFAULTS.dark;
  setInputValue('headerTextColorInput', settings.headerTextColor || currentThemeColors.headerTextColor);
  setInputValue('headerIconColorInput', settings.headerIconColor || currentThemeColors.headerIconColor);

  // Bubble colors
  const theme = settings.theme || 'dark';
  const themeColors = THEME_DEFAULTS[theme] || THEME_DEFAULTS.dark;
  const defaultOutColor = themeColors.bubbleOutColor;
  const defaultInColor = themeColors.bubbleInColor;
  setInputValue('bubbleOutColorInput', settings.bubbleOutColor || defaultOutColor);
  setInputValue('bubbleInColorInput', settings.bubbleInColor || defaultInColor);

  // Typography
  setInputValue('fontSizeControl', settings.chatFontSize);
  setTextContent('fontSizeValue', `${settings.chatFontSize}px`);
  setInputValue('lineHeightControl', settings.chatLineHeight);
  const lineHeight = Number(settings.chatLineHeight) || 1.4;
  setTextContent('lineHeightValue', `${lineHeight.toFixed(2).replace(/\.00$/, '')}x`);
  setInputValue('bubbleSizeControl', settings.bubbleSize);
  setTextContent('bubbleSizeValue', `${settings.bubbleSize}%`);
  setInputValue('bubblePaddingYControl', settings.bubblePaddingY);
  setTextContent('bubblePaddingYValue', `${settings.bubblePaddingY}px`);

  // Status bar layout
  const sbHeight = settings.statusBarHeight ?? 28;
  const sbFont = settings.statusBarFontSize ?? 11;
  const sbIcon = settings.statusBarIconScale ?? 1;
  setInputValue('statusBarHeightControl', sbHeight);
  setTextContent('statusBarHeightValue', `${sbHeight}px`);
  setInputValue('statusBarFontSizeControl', sbFont);
  setTextContent('statusBarFontSizeValue', `${sbFont}px`);
  setInputValue('statusBarIconScaleControl', sbIcon);
  setTextContent('statusBarIconScaleValue', `${Number(sbIcon).toFixed(2).replace(/\.?0+$/, '')}x`);

}

function syncDeviceProfile() {
  const phone = document.querySelector('.stage .phone');
  if (phone) {
    phone.dataset.deviceProfile = normalizeDeviceProfile(state.get('settings.deviceProfile'));
    syncDeviceLayout(phone);
  }
}

// Profil ve geri alma işlemleri konuşma taslaklarını veya oynatmayı etkilemez.
function renderAppearance() {
  syncDeviceProfile();
  const settings = state.get('settings');
  applyTheme(settings.theme);
  populateAppearance(settings);
  syncHeader();
  applyWallpaper();
  applyAllTypography();
  updateStatusBar();
  applyBatterySettings();
  applyStatusBarLayout();
  document.querySelector('.phone .status-operator').textContent = settings.operatorName || 'Turkcell';
}

function selectChatTheme(theme) {
  setTheme(theme);
  renderAppearance();
}

function toggleTheme() {
  selectChatTheme(state.get('settings.theme') === 'dark' ? 'light' : 'dark');
}

/**
 * Update theme toggle button states
 */
function updateThemeButtons(theme) {
  const darkBtn = $('themeDarkBtn');
  const lightBtn = $('themeLightBtn');
  if (!darkBtn || !lightBtn) return;

  if (theme === 'light') {
    darkBtn.setAttribute('aria-pressed', 'false');
    lightBtn.setAttribute('aria-pressed', 'true');
    darkBtn.classList.add('secondary');
    lightBtn.classList.remove('secondary');
    // Primary style for active button
    lightBtn.style.background = 'var(--wa-green)';
    lightBtn.style.color = THEME_DEFAULTS.activeButtonTextColor;
    lightBtn.style.borderColor = 'transparent';
    darkBtn.style.background = '';
    darkBtn.style.color = '';
    darkBtn.style.borderColor = '';
  } else {
    darkBtn.setAttribute('aria-pressed', 'true');
    lightBtn.setAttribute('aria-pressed', 'false');
    lightBtn.classList.add('secondary');
    darkBtn.classList.remove('secondary');
    // Primary style for active button
    darkBtn.style.background = 'var(--wa-green)';
    darkBtn.style.color = THEME_DEFAULTS.activeButtonTextColor;
    darkBtn.style.borderColor = 'transparent';
    lightBtn.style.background = '';
    lightBtn.style.color = '';
    lightBtn.style.borderColor = '';
  }
}

/**
 * Basit click → fonksiyon eşleştirmeleri (data-driven event map)
 */
const CLICK_MAP = [
  // People
  ['savePersonBtn',     savePerson],
  ['newPersonBtn',      clearPersonForm],
  ['clearAvatarBtn',    clearPersonAvatar],
  ['deletePersonBtn',   deletePerson],
  ['applyJsonBtn',      applyPeopleFromJson],
  ['refreshJsonBtn',    refreshPeopleJson],
  // Player
  ['loadBtn',           loadScriptWithAnalytics],
  ['stepBtn',           step],
  ['playBtn',           previewConversation],
  ['pauseBtn',          togglePlayPause],
  ['resetBtn',          previewConversation],
  // Phone-only mode
  ['phoneOnlyBtn',      togglePhoneOnlyMode],
  ['phoneOnlyExitBtn',  togglePhoneOnlyMode],
  // Theme toggle (quick)
  ['actionThemeToggleBtn', toggleEditorTheme],
  ['potThemeToggleBtn',    toggleTheme],
  // Screenshot
  ['screenshotBtn',     takeScreenshot],
  ['potScreenshotBtn',  takeScreenshot],
];

/**
 * Color picker eşleştirmeleri — input + change aynı handler'ı tetikler
 */
const COLOR_PICKER_MAP = [
  ['wallpaperColor',        setWallpaperColor],
  ['headerColorInput',      setHeaderColor],
  ['headerTextColorInput',  setHeaderTextColor],
  ['headerIconColorInput',  setHeaderIconColor],
  ['bubbleOutColorInput',   setBubbleOutColor],
  ['bubbleInColorInput',    setBubbleInColor],
];

/**
 * Scale butonlarının ortak handler'ı
 */
function handleScaleClick(e) {
  const btn = e.target.closest('[data-scale]');
  if (!btn) return;
  const scale = parseFloat(btn.dataset.scale);
  setPhoneScale(scale);
  syncScaleButtons(scale);
}

/**
 * Bind all event handlers
 */
function bindEventHandlers() {
  // Data-driven click bindings
  CLICK_MAP.forEach(([id, handler]) => bindClick(id, handler));

  // Color picker bindings (input + change → value handler)
  COLOR_PICKER_MAP.forEach(([id, setter]) => {
    const handler = (e) => setter(e.target.value);
    bindInput(id, handler);
    bindChange(id, handler);
  });

  // === GROUP SETTINGS ===
  bindClick('applyGroupBtn', () => {
    const ok = updateGroupFromForm();
    if (!ok) return;
    syncHeader();
    showSuccess('Ayarlar uygulandı!');
  });

  bindClick('clearGroupPhotoBtn', () => {
    clearGroupPhoto();
    setInputValue('groupPhotoUrl', '');
    const fileInput = $('groupPhotoFile');
    if (fileInput) fileInput.value = '';
    showSuccess('Fotoğraf kaldırıldı!');
  });

  bindChange('groupPhotoFile', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataURL(file);
      setGroupPhotoData(dataUrl);
      showSuccess('Fotoğraf yüklendi!');
    } catch (err) {
      showError('Fotoğraf yüklenemedi');
    }
  });

  // === STATUS BAR ===
  bindInput('operatorNameInput', (e) => setOperatorName(e.target.value.trim()));
  bindInput('statusTimeInput', (e) => setStatusTime(e.target.value));
  bindChange('batteryVisible', (e) => setBatteryVisible(e.target.checked));

  bindInput('batteryPercentInput', (e) => {
    const value = clampInputValue(e.target, 0, 100, 95, 'Batarya % 0-100 arasında olmalı.');
    setBatteryPercent(value);
  });

  bindInput('batteryHealthInput', (e) => {
    const value = clampInputValue(e.target, 0, 100, 100, 'Sağlık yüzdesi 0-100 arasında olmalı.');
    setBatteryHealth(value);
  });

  // === WALLPAPER ===
  bindChange('wallpaperPreset', (e) => setWallpaperPreset(e.target.value));

  bindChange('wallpaperImageFile', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readFileAsDataURL(file);
      setWallpaperImage(dataUrl);
      showSuccess('Duvar kağıdı yüklendi!');
    } catch (err) {
      showError('Görsel yüklenemedi');
    }
  });

  bindClick('clearWallpaperBtn', () => {
    clearWallpaper();
    const theme = state.get('settings.theme') || 'dark';
    const themeColors = THEME_DEFAULTS[theme] || THEME_DEFAULTS.dark;
    setInputValue('wallpaperPreset', themeColors.wallpaperPreset);
    setInputValue('wallpaperColor', themeColors.wallpaperColor);
    const fileInput = $('wallpaperImageFile');
    if (fileInput) fileInput.value = '';
    showSuccess('Duvar kağıdı sıfırlandı!');
  });

  // === THEME TOGGLE ===
  bindClick('themeDarkBtn', () => selectChatTheme('dark'));
  bindClick('themeLightBtn', () => selectChatTheme('light'));

  // === RESET BUTTONS ===
  bindClick('resetHeaderColorBtn', () => {
    const theme = state.get('settings.theme') || 'dark';
    const colors = THEME_DEFAULTS[theme] || THEME_DEFAULTS.dark;
    setHeaderColor(colors.headerColor);
    setHeaderTextColor(null);
    setHeaderIconColor(null);
    setInputValue('headerColorInput', colors.headerColor);
    setInputValue('headerTextColorInput', colors.headerTextColor);
    setInputValue('headerIconColorInput', colors.headerIconColor);
  });

  bindClick('resetBubbleColorsBtn', () => {
    resetBubbleColors();
    const theme = state.get('settings.theme') || 'dark';
    const themeColors = THEME_DEFAULTS[theme] || THEME_DEFAULTS.dark;
    setInputValue('bubbleOutColorInput', themeColors.bubbleOutColor);
    setInputValue('bubbleInColorInput', themeColors.bubbleInColor);
    showSuccess('Balon renkleri sıfırlandı!');
  });

  // === TICK STATUS ===
  ['tickSentBtn', 'tickDeliveredBtn', 'tickReadBtn'].forEach(id => {
    bindClick(id, () => {
      const btn = $(id);
      if (!btn) return;
      state.set('settings.tickStatus', btn.dataset.tick);
      document.querySelectorAll('.tick-btn').forEach(b => {
        const isActive = b === btn;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-pressed', String(isActive));
      });
      updateAllTicks();
    });
  });

  // === TYPOGRAPHY ===
  bindInput('fontSizeControl', (e) => {
    const val = Number(e.target.value);
    setFontSize(val);
    setTextContent('fontSizeValue', `${val}px`);
  });

  bindInput('lineHeightControl', (e) => {
    const val = parseFloat(e.target.value);
    setLineHeight(val);
    setTextContent('lineHeightValue', `${val.toFixed(2).replace(/\.00$/, '')}x`);
  });

  bindInput('bubbleSizeControl', (e) => {
    const val = Number(e.target.value);
    setBubbleSize(val);
    setTextContent('bubbleSizeValue', `${val}%`);
  });

  bindInput('bubblePaddingYControl', (e) => {
    const val = Number(e.target.value);
    setBubblePaddingY(val);
    setTextContent('bubblePaddingYValue', `${val}px`);
  });

  // === STATUS BAR LAYOUT ===
  bindInput('statusBarHeightControl', (e) => {
    const val = Number(e.target.value);
    setStatusBarHeight(val);
    setTextContent('statusBarHeightValue', `${val}px`);
  });

  bindInput('statusBarFontSizeControl', (e) => {
    const val = parseFloat(e.target.value);
    setStatusBarFontSize(val);
    setTextContent('statusBarFontSizeValue', `${val}px`);
  });

  bindInput('statusBarIconScaleControl', (e) => {
    const val = parseFloat(e.target.value);
    setStatusBarIconScale(val);
    setTextContent('statusBarIconScaleValue', `${val.toFixed(2).replace(/\.?0+$/, '')}x`);
  });

  bindInput('statusBarTextColorInput', e => state.set('settings.statusBarTextColor', e.target.value));
  bindClick('autoStatusInk', () => state.set('settings.statusBarTextColor', null));
  bindInput('statusBarColorInput', (e) => {
    setStatusBarColor(e.target.value);
  });

  bindClick('resetStatusBarColorBtn', () => {
    state.set('settings', { ...state.get('settings'), statusBarColor: null, statusBarTextColor: null });
    showToast('Durum çubuğu tema renklerine döndü', 'success');
  });

  // === MESSAGE TIMES ===
  bindChange('autoMessageTimesToggle', (e) => {
    state.set('messageTimes.auto', e.target.checked);
    updateMessageTimeModeUI();
    if (e.target.checked) regenerateMessageTimes();
  });

  bindInput('messageBaseTimeInput', (e) => {
    state.set('messageTimes.baseTime', e.target.value || nowTime());
    if (state.get('messageTimes.auto')) regenerateMessageTimes();
  });

  bindInput('messageIncrementInput', (e) => {
    const val = clampInputValue(e.target, 0, 180, 1, 'Artış dakikası 0-180 arasında olmalı.');
    state.set('messageTimes.increment', val);
    if (state.get('messageTimes.auto')) regenerateMessageTimes();
  });

  // === PEOPLE (file upload) ===
  bindChange('pAvatarFile', async (e) => {
    const file = e.target.files?.[0];
    if (!file) {
      state.data.pendingPersonAvatarDataUrl = null;
      return;
    }
    try {
      const dataUrl = await readFileAsDataURL(file);
      state.data.pendingPersonAvatarDataUrl = dataUrl;
      showSuccess('Avatar yüklendi!');
    } catch (err) {
      showError('Avatar yüklenemedi');
    }
  });

  // === SCALE CONTROLS (event delegation) ===
  document.querySelectorAll('.scale-btn, .pot-scale').forEach(btn => {
    btn.addEventListener('click', handleScaleClick);
  });

  // === EXPORT/IMPORT ===
  bindClick('saveAllBtn', () => {
    storage.exportToFile();
    showSuccess('Dosya indirildi!');
  });

  bindClick('loadAllBtn', () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        await storage.importFromFile(file);
        applyFullState();
        showSuccess('Dosya yüklendi!');
      } catch (err) {
        showError(err.message);
      }
    };
    input.click();
  });

  // === SCENE MANAGEMENT ===
  bindClick('saveSceneBtn', () => {
    const input = $('sceneNameInput');
    const name = input?.value?.trim();
    if (!name) {
      markInvalid('sceneNameInput', 'Projeye bir ad verin.');
      input?.focus();
      return;
    }
    clearInvalid('sceneNameInput');
    const scene = sceneManager.save(name, { category: $('sceneCategoryInput')?.value });
    if (!scene) {
      markInvalid('sceneNameInput', 'Proje kaydedilemedi. Dosya indirerek yedekleyebilirsiniz.');
      return;
    }
    trackUsage('scene_save', { category: scene.category });
    input.value = '';
    renderSceneUx();
    showHint('sceneNameInput', 'Proje bu cihazda kaydedildi.');
  });

  bindInput('sceneSearchInput', renderSceneList);

  bindClick('loadInteractiveDemoBtn', () => {
    trackUsage('template_load', { source: 'interactive_demo', templateId: 'interactive-demo' });
  });

  bindClick('groupBuilderPlayBtn', () => {
    trackUsage('group_builder_play', { source: 'group_builder' });
  });

  bindClick('refreshAnalyticsBtn', renderAnalyticsPanel);

  bindClick('clearAnalyticsBtn', () => {
    if (!confirm('Yerel kullanım özetini temizlemek istediğinizden emin misiniz?')) return;
    analyticsManager.clear();
    renderAnalyticsPanel();
    showSuccess('Kullanım özeti temizlendi!');
  });

  bindEvent('sceneNameInput', 'keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('saveSceneBtn')?.click();
    }
  });

  bindClick('clearAllBtn', async () => {
    const ok = await confirmModal({
      title: 'Tüm veriyi sil',
      message: 'Tüm veriyi silmek istediğinizden emin misiniz? Bu işlem senaryo, kişiler ve ayarları temizler.',
      confirmLabel: 'Sil',
      danger: true,
    });
    if (!ok) return;
    runUndoable({
      message: 'Tüm veri silindi',
      action: () => {
        storage.clear();
        state.reset();
        state.set('player.script', DEFAULT_SCRIPT);
        applyFullState();
      },
    });
  });
}

/**
 * Update group settings from form
 */
function updateGroupFromForm() {
  const titleInput = $('groupTitle');
  const subtitleInput = $('groupSubtitle');
  const dayLabelInput = $('dayLabel');
  const photoInput = $('groupPhotoUrl');

  const title = titleInput?.value?.trim() || '';
  const subtitle = subtitleInput?.value?.trim() || '';
  const dayLabel = dayLabelInput?.value?.trim() || 'Bugün';
  const photoUrl = photoInput?.value?.trim() || '';

  clearInvalid('groupTitle');
  clearInvalid('groupPhotoUrl');

  if (!title) {
    markInvalid('groupTitle', 'Grup adı boş bırakılamaz');
    showError('Grup adı gerekli.');
    return false;
  }

  if (photoUrl && !isValidUrl(photoUrl)) {
    markInvalid('groupPhotoUrl', 'Geçerli bir bağlantı girin');
    showError('Fotoğraf bağlantısı okunamadı.');
    return false;
  }

  state.set('group.title', title);
  state.set('group.subtitle', subtitle);
  state.set('group.dayLabel', dayLabel);
  state.set('group.photoUrl', photoUrl);
  return true;
}

/**
 * Update message time mode UI visibility
 */
function updateMessageTimeModeUI() {
  const auto = state.get('messageTimes.auto');
  const autoSection = $('autoTimeSection');
  const manualSection = $('manualTimeSection');

  if (autoSection) autoSection.style.display = auto ? 'block' : 'none';
  if (manualSection) manualSection.style.display = auto ? 'none' : 'block';
}

// === HELPER FUNCTIONS ===

function setInputValue(id, value) {
  const el = $(id);
  if (el) el.value = el.type === 'color' && value === THEME_DEFAULTS.light.headerIconColor ? '#ffffff' : value ?? '';
}

function populateSceneCategoryOptions() {
  const select = $('sceneCategoryInput');
  if (!select || select.options.length > 0) return;
  select.replaceChildren(...SCENE_CATEGORIES.map(category => (
    createElement('option', { value: category }, [category])
  )));
}

function setTextContent(id, text) {
  const el = $(id);
  if (el) el.textContent = text;
}

function setChecked(id, checked) {
  const el = $(id);
  if (el) el.checked = Boolean(checked);
}

function bindEvent(id, event, handler) {
  const el = $(id);
  if (el) el.addEventListener(event, handler);
}

function bindClick(id, handler) { bindEvent(id, 'click', handler); }
function bindChange(id, handler) { bindEvent(id, 'change', handler); }
function bindInput(id, handler) { bindEvent(id, 'input', handler); }

function clampInputValue(input, min, max, fallback, message = '') {
  if (!input) return fallback;
  const raw = Number(input.value);
  const safe = Number.isFinite(raw) ? raw : fallback;
  const clamped = Math.min(Math.max(safe, min), max);
  if (clamped !== raw && message) {
    showError(message);
  }
  input.value = clamped;
  return clamped;
}

// === LOCAL ANALYTICS ===

function trackUsage(name, metadata = {}) {
  try {
    analyticsManager.track(name, metadata);
    renderAnalyticsPanel();
  } catch (e) {
    Logger.warn('Analytics track error:', e);
  }
}

function trackOnboardingStep(step, action) {
  try {
    analyticsManager.recordOnboardingStep(step, action);
    renderAnalyticsPanel();
  } catch (e) {
    Logger.warn('Onboarding analytics error:', e);
  }
}

function loadScriptWithAnalytics(source = 'button') {
  const result = loadScript();
  trackUsage('script_load', {
    source,
    eventCount: result?.summary?.eventCount || 0,
    errors: result?.summary?.errors || 0,
    warnings: result?.summary?.warnings || 0,
  });
  return result;
}

function createAnalyticsMetric(label, value, detail = '') {
  return createElement('div', { className: 'analytics-metric' }, [
    createElement('span', { className: 'analytics-metric-label' }, [label]),
    createElement('strong', { className: 'analytics-metric-value' }, [String(value)]),
    ...(detail ? [createElement('span', { className: 'analytics-metric-detail' }, [detail])] : []),
  ]);
}

function formatOnboardingDrop(funnel) {
  if (funnel.status === 'completed') return 'Rehber tamamlandı';
  if (funnel.status === 'not_started') return 'Henüz rehber sinyali yok';
  const step = funnel.dropOffStep ? `Adım ${funnel.dropOffStep}` : 'İlk adım';
  return funnel.status === 'skipped' ? `${step} sonrası geçildi` : `${step} civarında kaldı`;
}

function renderAnalyticsPanel() {
  const container = $('analyticsSummary');
  if (!container) return;

  const summary = analyticsManager.getSummary(ANALYTICS_SUMMARY_DAYS);
  const sceneActions = summary.actions.sceneSave + summary.actions.sceneLoad + summary.actions.sceneDelete;
  const dailyTotal = Object.values(summary.dailyCounts).reduce((sum, count) => sum + count, 0);
  const statusText = ONBOARDING_STATUS_TEXT[summary.onboarding.status] || summary.onboarding.status;

  container.replaceChildren();

  if (summary.totalEvents === 0) {
    container.appendChild(createElement('div', { className: 'analytics-empty' }, [
      'Henüz yerel kullanım verisi yok.'
    ]));
    return;
  }

  container.appendChild(createElement('div', { className: 'analytics-metric-grid' }, [
    createAnalyticsMetric('Toplam', summary.totalEvents, `Son ${summary.days} gün`),
    createAnalyticsMetric('Oynat', summary.actions.play),
    createAnalyticsMetric('Ekran', summary.actions.screenshot),
    createAnalyticsMetric('Sahne', sceneActions),
    createAnalyticsMetric('Şablon', summary.actions.templateLoad + summary.actions.groupBuilderPlay),
    createAnalyticsMetric('Rehber', statusText),
  ]));

  container.appendChild(createElement('div', { className: 'analytics-funnel' }, [
    createElement('span', { className: 'analytics-funnel-label' }, ['Onboarding']),
    createElement('strong', {}, [formatOnboardingDrop(summary.onboarding)]),
    createElement('span', { className: 'analytics-metric-detail' }, [`${dailyTotal} olay / ${summary.days} gün`]),
  ]));

  container.appendChild(createElement('div', { className: 'analytics-recommendation' }, [
    createElement('span', { className: 'analytics-funnel-label' }, ['Karar desteği']),
    createElement('strong', {}, [summary.recommendation]),
  ]));
}

// === PHONE-ONLY MODE ===

function togglePhoneOnlyMode() {
  void toggleRecordingView();
}

/** Tüm scale butonlarını (action bar + toolbar) senkronize et */
function syncScaleButtons(scale) {
  document.querySelectorAll('.scale-btn, .pot-scale').forEach(b => {
    b.classList.toggle('active', parseFloat(b.dataset.scale) === scale);
  });
}

// === SCREENSHOT ===

/** Output is prepared from a read-only snapshot; the live phone is untouched. */
function takeScreenshot({ videoRange = null } = {}) {
  const source = isRecordingViewActive() ? 'phone_only' : 'action_bar';
  return openImageExport({
    videoRange,
    onCleanRecord: () => {
      returnToPreview();
      showPhoneChatDetail();
      if (!isRecordingViewActive()) togglePhoneOnlyMode();
    },
    onSuccess: ({ scope, format, pages } = {}) => {
      markOnboardingGoal('firstScreenshot');
      trackUsage('screenshot', { source, scope, format, pages });
    },
    onUsage: (action, metadata = {}) => trackUsage('screenshot', { action, pages: metadata.pages }),
  });
}

// === SCENE MANAGEMENT ===

/** Sahne yüklendikten sonra tüm UI'ı senkronize et */
function applyFullState() {
  populateFormFields();
  renderPeopleList();
  renderAppearance();
  rebuildChat();
}

function renderSceneUx() {
  renderLastScenePrompt();
  renderRecentScenes();
  renderSceneList();
}

function getSceneSearchQuery() {
  return ($('sceneSearchInput')?.value || '').trim().toLocaleLowerCase('tr-TR');
}

function sceneMatchesQuery(scene, query) {
  if (!query) return true;
  const haystack = `${scene.name || ''} ${scene.category || ''}`.toLocaleLowerCase('tr-TR');
  return haystack.includes(query);
}

function formatSceneTimestamp(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const dateStr = date.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const timeStr = date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  return `${dateStr} ${timeStr}`;
}

function createSceneBadge(scene) {
  return createElement('span', { className: 'scene-category' }, [scene.category || 'Genel']);
}

async function loadSceneById(id, source = 'list') {
  if (!Number.isFinite(id)) return;
  const ok = await confirmModal({
    title: 'Projeyi aç',
    message: 'Bu kayıtlı proje açılsın mı? Mevcut çalışma değiştirilecek; Geri Al ile dönebilirsiniz.',
    confirmLabel: 'Yükle',
  });
  if (!ok) return;
  runUndoable({
    message: 'Proje açıldı',
    action: () => {
      const loaded = sceneManager.load(id);
      if (loaded) {
        applyFullState();
        renderSceneUx();
        trackUsage('scene_load', { source });
      }
    },
  });
}

function createQuickSceneButton(scene) {
  return createElement('button', {
    type: 'button',
    className: 'scene-quick-btn',
    title: `${scene.name} yükle`,
    onClick: () => loadSceneById(Number(scene.id), 'recent'),
  }, [
    createElement('span', { className: 'scene-quick-name' }, [scene.name]),
    createElement('span', { className: 'scene-quick-meta' }, [scene.category || 'Genel'])
  ]);
}

function renderRecentScenes() {
  const container = $('recentScenes');
  if (!container) return;

  const recent = sceneManager.getRecent(5);
  if (recent.length === 0) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  container.hidden = false;
  container.replaceChildren(
    createElement('div', { className: 'scene-section-label' }, ['Son 5 proje']),
    createElement('div', { className: 'scene-quick-items' }, recent.map(createQuickSceneButton))
  );
}

function renderLastScenePrompt() {
  const container = $('lastScenePrompt');
  if (!container) return;

  const scene = sceneManager.getLastLoaded();
  if (!scene) {
    container.hidden = true;
    container.replaceChildren();
    return;
  }

  container.hidden = false;
  container.replaceChildren(
    createElement('div', { className: 'scene-last-info' }, [
      createElement('span', { className: 'scene-last-label' }, ['Son açılan proje']),
      createElement('strong', {}, [scene.name]),
      createElement('span', { className: 'scene-last-date' }, [formatSceneTimestamp(scene.lastAccessedAt)])
    ]),
    createElement('button', {
      type: 'button',
      className: 'btn-sm scene-last-load',
      onClick: () => loadSceneById(Number(scene.id), 'last_prompt'),
    }, ['Geri Yükle'])
  );
}

function renderSceneList() {
  const container = $('sceneList');
  if (!container) return;

  const scenes = sceneManager.getAll();
  const query = getSceneSearchQuery();
  const filteredScenes = scenes.filter(scene => sceneMatchesQuery(scene, query));

  if (scenes.length === 0) {
    container.replaceChildren(createElement('p', { className: 'hint' }, ['Henüz kayıtlı proje yok.']));
    return;
  }

  if (filteredScenes.length === 0) {
    container.replaceChildren(createElement('p', { className: 'hint' }, ['Aramayla eşleşen proje yok.']));
    return;
  }

  container.replaceChildren();
  for (const scene of filteredScenes) {
    const date = new Date(scene.timestamp);
    const dateStr = date.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const timeStr = date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

    container.appendChild(createElement('div', { className: 'scene-item', dataset: { sceneId: scene.id } }, [
      createElement('div', { className: 'scene-info' }, [
        createElement('span', { className: 'scene-name' }, [scene.name]),
        createSceneBadge(scene),
        createElement('span', { className: 'scene-date' }, [`${dateStr} ${timeStr}`])
      ]),
      createElement('div', { className: 'scene-actions' }, [
        createElement('button', { type: 'button', className: 'btn-sm scene-load-btn', dataset: { sceneId: scene.id } }, ['Yükle']),
        createElement('button', { type: 'button', className: 'btn-sm danger scene-delete-btn', dataset: { sceneId: scene.id } }, ['Sil'])
      ])
    ]));
  }
}

/** Scene list event delegation — tek listener, her render'da yeniden eklenmez */
function initSceneListDelegation() {
  const container = $('sceneList');
  if (!container) return;

  container.addEventListener('click', async (e) => {
    const loadBtn = e.target.closest('.scene-load-btn');
    if (loadBtn) {
      loadSceneById(Number(loadBtn.dataset.sceneId), 'list');
      return;
    }

    const deleteBtn = e.target.closest('.scene-delete-btn');
    if (deleteBtn) {
      const id = Number(deleteBtn.dataset.sceneId);
      const ok = await confirmModal({
        title: 'Kayıtlı projeyi sil',
        message: 'Bu kayıtlı proje silinsin mi? İndirilmiş dosyalar etkilenmez.',
        confirmLabel: 'Sil',
        danger: true,
      });
      if (!ok) return;
      if (!sceneManager.delete(id)) return;
      trackUsage('scene_delete', { source: 'list' });
      renderSceneUx();
      showHint('sceneNameInput', 'Kayıtlı proje silindi.');
    }
  });
}

// escapeHtml is imported from utils.js

// === PHONE SCALE ===

function setPhoneScale(scale) {
  const phone = document.querySelector('.phone');
  if (!phone) return;

  if (scale === 1) {
    phone.style.transform = '';
  } else {
    phone.style.transform = `scale(${scale})`;
    phone.style.transformOrigin = 'center center';
  }
}

/**
 * Tutorial rehberleri — ilk açılış kontrolü (Faz 16)
 */
function initTutorials() {
  const TUTORIAL_KEY = 'wa_sim_tutorials_seen';
  const seen = safeStorageGet(TUTORIAL_KEY);
  const tutorials = document.querySelectorAll('.tutorial-guide');

  if (!seen) {
    // İlk ziyaret — rehberleri açık göster
    tutorials.forEach(t => t.setAttribute('open', ''));
    safeStorageSet(TUTORIAL_KEY, '1');
  }
}

function playWithGoal() {
  if (play()) {
    markOnboardingGoal('firstPlay');
    const player = state.get('player') || {};
    trackUsage('play', { source: 'main_controls', eventCount: player.queue?.length || 0 });
  }
}

/** Space kısayolu — oynatmayı başlat/duraklat */
function previewConversation() {
  loadScript();
  returnToPreview();
  showPhoneChatDetail();
  playWithGoal();
}

function initConversationPlayback() {
  const names = { playBtn: 'Önizlemeyi Oynat', pauseBtn: 'Devam Et', resetBtn: 'Baştan Oynat' };
  Object.entries(names).forEach(([id, label]) => { const button = $(id); if (button) button.textContent = label; });
  const advanced = $('conversationTextAdvanced');
  ['loadBtn', 'stepBtn'].forEach((id) => { if ($(id) && advanced) advanced.append($(id)); });
  const media = $('mediaInsertBtn')?.closest('.form-group');
  if (media && advanced && !media.contains(advanced)) advanced.append(media);
  const interactivePanel = $('tabInteractive');
  if (interactivePanel) {
    const interactiveTools = document.createElement('details');
    interactiveTools.id = 'conversationInteractiveAdvanced';
    interactiveTools.className = 'conversation-advanced';
    interactiveTools.innerHTML = '<summary>Gelişmiş · İnteraktif araçlar</summary>';
    $('script').append(interactiveTools);
    interactivePanel.classList.remove('script-tab-panel');
    interactiveTools.append(interactivePanel);
    const manual = $('manualSender')?.closest('details');
    if (manual) interactiveTools.append(manual);
  }
  document.querySelector('#script .script-tabs')?.setAttribute('hidden', '');
  const previewControls = document.createElement('div');
  previewControls.className = 'workspace-preview-controls';
  previewControls.setAttribute('role', 'group');
  previewControls.setAttribute('aria-label', 'Önizleme oynatma kontrolleri');
  previewControls.dataset.html2canvasIgnore = 'true';
  const previewStatus = createElement('span', { role: 'status' });
  const previewPause = createElement('button', { id: 'previewPauseBtn', type: 'button', onClick: togglePlayPause }, ['Duraklat']);
  const previewRestart = createElement('button', { type: 'button', onClick: previewConversation }, ['Baştan']);
  previewControls.append(previewStatus, previewPause, previewRestart);
  document.querySelector('.workspace-workbar')?.prepend(previewControls);
  const refresh = () => {
    const player = state.get('player');
    const button = $('pauseBtn');
    if (!button) return;
    button.textContent = player.paused ? 'Devam Et' : 'Duraklat';
    const otherChat = player.queueTarget !== state.get('conversations.activeId');
    button.disabled = otherChat || !player.queue?.length || (player.paused && player.cursor >= player.queue.length);
    previewControls.hidden = otherChat || !player.queue?.length || player.cursor >= player.queue.length;
    previewPause.textContent = button.textContent;
    previewPause.disabled = button.disabled;
    previewStatus.textContent = player.paused ? 'Duraklatıldı' : 'Oynatılıyor';
  };
  state.subscribe((path) => { if (!path || ['player.playback', 'conversations', 'conversations.activeId'].includes(path)) refresh(); });
  refresh();
}

// Quick seek stays available alongside the detailed timeline.
function initTimeSeek() {
  const section = $('taskPlayback');
  const body = section?.querySelector('.accordion-body');
  if (!body) return;
  const timelineButton = createElement('button', {
    id: 'timelineEditorBtn', type: 'button', className: 'secondary timeline-editor-launch', onClick: () => {
      openTimelineEditor({
        onPreview: () => {
          returnToPreview();
          showPhoneChatDetail();
        },
        onExportRange: videoRange => {
          returnToPreview();
          showPhoneChatDetail();
          takeScreenshot({ videoRange });
        },
      });
    },
  }, ['Zaman Çizelgesi']);
  const behaviorButton = createElement('button', {
    id: 'characterBehaviorBtn', type: 'button', className: 'secondary timeline-editor-launch',
    'aria-haspopup': 'dialog', onClick: () => {
      const context = getCharacterBehaviorContext();
      openCharacterBehaviorDialog({
        people: context.people,
        selfName: context.selfName,
        activeTitle: context.activeTitle,
        behavior: context.behavior,
        onPreview: profiles => prepareCharacterBehaviorPreview(profiles, context.signature),
        onApply: applyCharacterBehaviorPreview,
      });
    },
  }, ['Karakter davranışları']);
  body.prepend(behaviorButton, timelineButton);
  const input = createElement('input', {
    id: 'playbackSeekSeconds', type: 'number', min: '0', step: 'any',
    inputmode: 'decimal', value: '0', 'aria-describedby': 'playbackSeekStatus',
  });
  const button = createElement('button', { id: 'playbackSeekBtn', type: 'submit', className: 'secondary' }, ['Git']);
  const status = createElement('p', { id: 'playbackSeekStatus', className: 'hint', role: 'status' });
  const form = createElement('form', { className: 'playback-seek', 'aria-label': 'Önizlemede zamana git', novalidate: '' }, [
    createElement('label', { for: input.id }, ['Zamana git (saniye)']),
    createElement('div', { className: 'playback-seek-row' }, [input, button]),
    status,
  ]);
  function refresh() {
    const timeline = getPlaybackTimeline();
    const available = Boolean(timeline?.entries?.length);
    const total = available ? timeline.durationMs / 1000 : 0;
    input.max = String(total);
    button.disabled = input.disabled = !available;
    input.removeAttribute('aria-invalid');
    status.textContent = available
      ? 'Sahne süresi: ' + total.toLocaleString('tr-TR', { maximumFractionDigits: 3 }) + ' sn.'
      : 'Önce bir senaryo hazırlayın.';
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    const ms = Math.round(input.valueAsNumber * 1000);
    const duration = getPlaybackTimeline()?.durationMs || 0;
    if (!Number.isFinite(ms) || ms < 0 || ms > duration || button.disabled) {
      input.setAttribute('aria-invalid', 'true');
      status.textContent = '0 ile ' + (duration / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 3 }) + ' saniye arasında geçerli bir değer yazın.';
      input.focus();
      return;
    }
    if (!seekPlayback(ms)) return;
    input.removeAttribute('aria-invalid');
    const time = (getPlaybackPosition() / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 3 });
    status.textContent = time + '. saniyede duraklatıldı.';
    returnToPreview();
    showPhoneChatDetail();
    showToast(time + ' sn · Duraklatıldı');
  });
  body.append(form);
  section.addEventListener('toggle', () => { if (section.open) refresh(); });
  state.subscribe(path => {
    if (!path || ['player.script', 'player.speed', 'player.jitter', 'conversations', 'conversations.activeId', 'selfName', 'messageTimes'].some(key => path === key || path.startsWith(key + '.'))) {
      if (!path || path === 'conversations' || path === 'conversations.activeId') input.value = '0';
      // Skip calculating the full scene while this section is closed.
      if (section.open) refresh();
    }
  });
  refresh();
}

function togglePlayPause() {
  const player = state.get('player') || {};
  if (!player.paused && (player.playTimer || player.typingTimer)) {
    pause();
  } else {
    playWithGoal();
  }
}

/** Kısayol kartı modalı (? tuşu) */
function openShortcutsModal() {
  if (document.querySelector('.shortcuts-modal')) return;
  const rows = [
    ['Space', 'Oynat / Duraklat'],
    ['Ctrl / ⌘ + Z', 'Son işlemi geri al'],
    ['?', 'Bu kısayol kartını aç'],
    ['Esc', 'Açık pencereyi kapat'],
  ];
  const list = createElement('div', { className: 'shortcuts-list' },
    rows.map(([key, desc]) => createElement('div', { className: 'shortcuts-row' }, [
      createElement('kbd', { className: 'shortcuts-key' }, [key]),
      createElement('span', { className: 'shortcuts-desc' }, [desc]),
    ]))
  );
  const res = openModal({ title: 'Klavye Kısayolları', bodyNode: list, buttons: [{ label: 'Kapat' }] });
  res.card.classList.add('shortcuts-modal');
}

/** Global klavye kısayolları */
function initKeyboardShortcuts() {
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    const inEditable = t && (
      t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' ||
      t.isContentEditable || t.tagName === 'BUTTON'
    );

    if ((e.ctrlKey || e.metaKey) && ((e.shiftKey && e.key.toLowerCase() === 'z') || e.key.toLowerCase() === 'y')) {
      if (inEditable) return;
      e.preventDefault();
      redoLast();
      return;
    }

    // Ctrl/Cmd+Z — geri al (editör alanları hariç, native undo korunur)
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
      if (inEditable) return;
      e.preventDefault();
      undoLast();
      return;
    }

    if (inEditable) return;

    // Space — oynat/duraklat
    if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      togglePlayPause();
      return;
    }

    // ? — kısayol kartı
    if (e.key === '?') {
      e.preventDefault();
      openShortcutsModal();
    }
  });
}

function initOnboardingAndMode() {
  migrateAdvancedPreferences();
  bindClick('reopenOnboardingBtn', () => openOnboarding());
  refreshGoalUI();
}

function getOnboardingGoals() {
  try {
    const parsed = JSON.parse(safeStorageGet(GOAL_KEY) || '{}');
    return {
      firstPlay: Boolean(parsed.firstPlay),
      firstScreenshot: Boolean(parsed.firstScreenshot),
    };
  } catch {
    return { firstPlay: false, firstScreenshot: false };
  }
}

function markOnboardingGoal(goal) {
  const goals = getOnboardingGoals();
  if (!Object.prototype.hasOwnProperty.call(goals, goal)) return;
  goals[goal] = true;
  safeStorageSet(GOAL_KEY, JSON.stringify(goals));
  trackUsage('onboarding_goal', { goal });
  refreshGoalUI();
}

function refreshGoalUI() {
  const goals = getOnboardingGoals();
  const goalMap = [
    ['goalPlayItem', goals.firstPlay],
    ['goalPlayChip', goals.firstPlay],
    ['goalShotItem', goals.firstScreenshot],
    ['goalShotChip', goals.firstScreenshot],
  ];
  goalMap.forEach(([id, done]) => {
    const el = $(id);
    if (!el) return;
    el.classList.toggle('done', done);
    el.setAttribute('data-status', done ? 'complete' : 'pending');
    const status = el.querySelector('.goal-status');
    if (status) status.textContent = done ? 'Tamamlandı' : 'Bekliyor';
  });
}

function openOnboarding(force = false) {
  const overlay = $('onboardingOverlay');
  const titleEl = $('onboardingTitle');
  const descEl = $('onboardingDesc');
  const stepEl = $('onboardingStepNo');
  const nextBtn = $('onboardingNextBtn');
  const skipBtn = $('onboardingSkipBtn');
  const card = overlay?.querySelector('.onboarding-card');
  if (!overlay || !titleEl || !descEl || !stepEl || !nextBtn || !skipBtn) return;
  const trigger = document.activeElement;

  const steps = [
    {
      title: 'Kişilerini hazırla',
      description: 'Kişiler bölümünden konuşacak kişileri ekle. Telefon ekranına dönüp düzenlemek istediğin sohbeti aç.',
      nextLabel: 'İleri'
    },
    {
      title: 'Mesajını yaz',
      description: 'Telefonun mesaj alanının üstünden bir konuşmacı seç. Senaryoya ekle modunda mesajını gönder. Geçici bir deneme için Canlı deneme modunu seç (mobilde Yazma araçları). Balona basılı tutarak mesajı düzenleyebilirsin.',
      nextLabel: 'Devam'
    },
    {
      title: 'Önizle, kaydet ve paylaş',
      description: 'Konuşma bölümünde Mesaj Ekle ile akışı düzenle, Oynat ile önizle. Görünüm ile stilini değiştir. Çıktı Al ile mevcut ekranı, uzun PNG veya görsel serisini seç. Proje → Proje Dosyasını İndir ile düzenlenebilir yedeğini kaydet.',
      nextLabel: 'Başla'
    }
  ];

  let currentStep = 0;
  const renderStep = () => {
    const step = steps[currentStep];
    titleEl.textContent = step.title;
    descEl.textContent = step.description;
    stepEl.textContent = String(currentStep + 1);
    nextBtn.textContent = step.nextLabel;
    refreshGoalUI();
    trackOnboardingStep(currentStep + 1, 'viewed');
  };

  const close = (action = 'completed') => {
    trackOnboardingStep(currentStep + 1, action);
    overlay.classList.remove('open');
    overlay.setAttribute('aria-hidden', 'true');
    surfaceManager.close(ONBOARDING_SURFACE_ID);
    safeStorageSet(ONBOARDING_KEY, '1');
    nextBtn.onclick = null;
    skipBtn.onclick = null;
    overlay.onclick = null;
  };

  nextBtn.onclick = () => {
    if (currentStep >= steps.length - 1) {
      close('completed');
      return;
    }
    trackOnboardingStep(currentStep + 1, 'advanced');
    currentStep += 1;
    renderStep();
  };
  skipBtn.onclick = () => close('skipped');
  overlay.onclick = (event) => {
    if (event.target === overlay && surfaceManager.isTop(ONBOARDING_SURFACE_ID)) {
      close('dismissed');
    }
  };

  if (force) safeStorageRemove(ONBOARDING_KEY);
  overlay.classList.add('open');
  overlay.setAttribute('aria-hidden', 'false');
  surfaceManager.open({
    id: ONBOARDING_SURFACE_ID,
    root: overlay,
    dialog: card,
    trigger,
    initialFocus: nextBtn,
    backdrop: overlay,
    requestClose: () => close('dismissed'),
  });
  trackOnboardingStep(1, 'opened');
  renderStep();
}

// Register mobile callbacks for app-level functions
registerMobileCallback('populateFormFields', populateFormFields);
registerMobileCallback('takeScreenshot', takeScreenshot);
registerMobileCallback('previewConversation', previewConversation);

// Initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

// PWA service worker kaydi — yalnizca http/https altinda (file:// portable build'de atlanir).
if (!import.meta.env.DEV && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}
