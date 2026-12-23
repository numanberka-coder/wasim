// Render in an inaccessible copy; never rearrange the real chat DOM/state.
import html2canvas from 'html2canvas';
import { buildMessageRow } from '../phone/messages.js';
import { cloneDeviceRail } from '../phone/device-layout.js';
import { state } from '../state.js';
import { referenceId } from './script-identity.js';
import { createExportSnapshot, selectExportRows } from './export-snapshot.js';
import { planExportPages, DEFAULT_EXPORT_LIMITS, ExportPlanError } from './export-pagination.js';

const MEDIA_TIMEOUT_MS = 3500;
const MAX_MEDIA_BYTES = 16 * 1024 * 1024;
const MAX_MEDIA_PIXELS = 25_000_000;
function abortError() { return new DOMException('Çıktı işlemi iptal edildi.', 'AbortError'); }
function checkAbort(signal) { if (signal?.aborted) throw abortError(); }

function withTimeout(promise, signal, delay = MEDIA_TIMEOUT_MS) {
  checkAbort(signal);
  let timer, abort;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Yükleme zaman aşımına uğradı.')), delay);
    abort = () => reject(abortError());
    signal?.addEventListener('abort', abort, { once: true });
  });
  return Promise.race([promise, deadline]).finally(() => {
    clearTimeout(timer); signal?.removeEventListener('abort', abort);
  });
}

function setSize(phone, width, height) {
  phone.style.setProperty('width', width + 'px', 'important');
  phone.style.setProperty('height', typeof height === 'number' ? height + 'px' : 'auto', 'important');
  for (const axis of ['width', 'height']) {
    phone.style.setProperty('min-' + axis, '0', 'important');
    phone.style.setProperty('max-' + axis, 'none', 'important');
  }
  phone.style.setProperty('transform', 'none', 'important');
}

function outerHeight(node) {
  const styles = getComputedStyle(node);
  return node.getBoundingClientRect().height + (parseFloat(styles.marginTop) || 0) + (parseFloat(styles.marginBottom) || 0);
}

function removeUi(root) {
  root.removeAttribute('id');
  root.querySelectorAll('.scenario-composer-tools,.composer-reply-draft,.header-dropdown,.phone-editor-layer,[data-html2canvas-ignore]').forEach(n => n.remove());
  for (const node of root.querySelectorAll('[id]')) {
    // Preserve internal SVG paint servers. Ordinary HTML ids must remain
    // unique to avoid interfering with selectors in the live application.
    if (node.namespaceURI !== 'http://www.w3.org/2000/svg') node.removeAttribute('id');
  }
  for (const node of root.querySelectorAll('button,input,textarea,select,a,[tabindex],[contenteditable]')) {
    node.tabIndex = -1; node.removeAttribute('contenteditable'); node.removeAttribute('autofocus');
  }
}

function cloneScreen(source) {
  const copy = source.cloneNode(true);
  // cloneNode does not copy current scroll/input state. Save pairs before
  // deleting editor nodes; restore scroll after media sizing.
  const pairs = [];
  const from = [source, ...source.querySelectorAll('*')], to = [copy, ...copy.querySelectorAll('*')];
  for (let i = 0; i < from.length; i++) {
    const a = from[i], b = to[i];
    if (a.scrollTop || a.scrollLeft) pairs.push([b, a.scrollTop, a.scrollLeft]);
    if (a instanceof HTMLInputElement || a instanceof HTMLTextAreaElement) {
      if (a.type !== 'file') b.value = a.value;
      if (a instanceof HTMLInputElement) b.checked = a.checked;
    }
  }
  removeUi(copy);
  copy.classList.add('exporting', 'export-screen');
  // Outer profile geometry may be scoped to the live stage/editor viewport.
  // Freeze its resolved corner radius before moving into the detached stage.
  const radius = getComputedStyle(source).borderRadius;
  if (radius) copy.style.setProperty('border-radius', radius, 'important');
  return {
    phone: copy,
    restoreScroll: () => { for (const [node, top, left] of pairs) if (node.isConnected) { node.scrollTop = top; node.scrollLeft = left; } },
  };
}

function systemRow(text) {
  const row = document.createElement('div');
  row.className = 'system-msg';
  const span = document.createElement('span');
  span.textContent = text; row.append(span); return row;
}

function buildConversation(source, options) {
  const snapshot = options.snapshot || createExportSnapshot();
  const rows = selectExportRows(snapshot, options);
  // Range starts/ends with its own grouping, but replies use the full context.
  const groups = rows.filter(row => row.kind === 'message').map(row => row.message);
  const phone = source.cloneNode(false);
  phone.classList.add('exporting', 'export-document');
  phone.dataset.phoneView = 'chat';
  const status = source.querySelector('.status-bar')?.cloneNode(true);
  const detail = source.querySelector('.phone-chat-detail')?.cloneNode(false) || document.createElement('section');
  detail.classList.add('phone-view', 'phone-chat-detail');
  const header = source.querySelector('.chat-header')?.cloneNode(true);
  if (status) phone.append(status);
  const chat = source.querySelector('.chat-body')?.cloneNode(false) || document.createElement('div');
  chat.classList.add('chat-body');
  const divider = source.querySelector('.day-divider')?.cloneNode(true);
  if (divider) chat.append(divider);
  if (header) detail.append(header);
  detail.append(chat); phone.append(detail);
  if (options.format === '9:16' || options.format === '4:5') {
    phone.classList.add('export-portrait');
  } else {
    cloneDeviceRail(source, phone);
  }
  const elements = rows.map((row, index) => {
    if (row.kind === 'system') return systemRow(row.text);
    const message = row.message;
    const context = message.scriptLineId && !referenceId(message.replyTo)
      ? snapshot.messages.slice(0, row.messageIndex - 1) : snapshot.messages;
    const element = buildMessageRow(message, context, groups);
    element.dataset.exportMessageIndex = String(row.messageIndex);
    element.dataset.exportRow = String(index);
    if (message.exportSpeakerColor) {
      const name = element.querySelector('.msg-name');
      if (name) name.style.color = message.exportSpeakerColor;
    }
    if (message.exportReplyColor) {
      const name = element.querySelector('.msg-reply-name'), bar = element.querySelector('.msg-reply-bar');
      if (name) name.style.color = message.exportReplyColor;
      if (bar) bar.style.background = message.exportReplyColor;
    }
    return element;
  });
  chat.append(...elements); removeUi(phone);
  return { phone, chat, divider, status, header, elements, snapshot, messageCount: snapshot.messageCount };
}

async function decodeUrl(url, signal) {
  const image = new Image();
  image.src = url;
  if (image.decode) await withTimeout(image.decode(), signal);
  else if (!image.complete) await withTimeout(new Promise((resolve, reject) => {
    image.onload = resolve; image.onerror = reject;
  }), signal);
  const pixels = image.naturalWidth * image.naturalHeight;
  if (!pixels || pixels > MAX_MEDIA_PIXELS) throw new Error('Görsel boyutu desteklenmiyor.');
  return pixels;
}

function createMediaLoader(signal, { maxSinglePixels = MAX_MEDIA_PIXELS, maxTotalPixels = Infinity, maxTotalBytes = Infinity } = {}) {
  const urls = new Set(), cache = new Map();
  let cachedPixels = 0, cachedBytes = 0;
  function reserve(pixels, bytes) {
    if (pixels > maxSinglePixels || cachedPixels + pixels > maxTotalPixels || cachedBytes + bytes > maxTotalBytes) {
      throw new Error('Görsel bellek sınırını aşıyor.');
    }
    cachedPixels += pixels; cachedBytes += bytes;
  }
  async function load(rawUrl) {
    const url = new URL(rawUrl, document.baseURI);
    if (!['http:', 'https:', 'data:', 'blob:', 'file:'].includes(url.protocol)) throw new Error('Geçersiz görsel.');
    if (['data:', 'blob:', 'file:'].includes(url.protocol)) {
      if (url.href.length > MAX_MEDIA_BYTES * 2) throw new Error('Görsel çok büyük.');
      reserve(await decodeUrl(url.href, signal), url.protocol === 'data:' ? url.href.length : 0);
      return url.href;
    }
    // Fetch CORS-safe assets once. Blob URL avoids taint/repeated requests.
    const ctrl = new AbortController(), onAbort = () => ctrl.abort();
    const timer = setTimeout(onAbort, MEDIA_TIMEOUT_MS);
    signal?.addEventListener('abort', onAbort, { once: true });
    let objectUrl;
    try {
      checkAbort(signal);
      const response = await fetch(url.href, { mode: 'cors', credentials: 'omit', signal: ctrl.signal });
      if (!response.ok || Number(response.headers.get('content-length')) > MAX_MEDIA_BYTES) throw new Error('Görsel yüklenemedi.');
      const blob = await response.blob();
      if (!blob.size || blob.size > MAX_MEDIA_BYTES || !blob.type.startsWith('image/')) throw new Error('Görsel yüklenemedi.');
      objectUrl = URL.createObjectURL(blob);
      const pixels = await decodeUrl(objectUrl, signal);
      checkAbort(signal);
      reserve(pixels, blob.size);
      urls.add(objectUrl); return objectUrl;
    } catch (error) {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      throw error;
    } finally { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); }
  }
  return {
    get(url) { if (!cache.has(url)) cache.set(url, load(url)); return cache.get(url); },
    dispose() { for (const url of urls) URL.revokeObjectURL(url); urls.clear(); cache.clear(); },
  };
}

function replaceBrokenImage(image) {
  const parent = image.parentElement;
  if (!parent) return;
  // Preserve the initials present behind avatars instead of a broken image.
  if (image.closest('.msg-avatar,.header-avatar,.phone-chat-entry-avatar,.phone-status-avatar,.phone-call-avatar')) {
    if (!parent.textContent.trim()) parent.append((image.alt || '?')[0]?.toUpperCase() || '?');
    image.remove(); return;
  }
  const placeholder = document.createElement('div');
  placeholder.className = 'export-media-placeholder';
  placeholder.textContent = (image.alt ? image.alt + ' · ' : '') + 'Görsel yüklenemedi';
  image.replaceWith(placeholder);
}

async function prepareMedia(root, signal, loader, warnings) {
  const entries = [...root.querySelectorAll('img')].map(image => {
    const source = image.currentSrc || image.getAttribute('src');
    // Export owns placeholders rather than appending live error fallbacks.
    image.onerror = null;
    image.removeAttribute('srcset'); image.removeAttribute('src'); image.loading = 'eager';
    return { image, source };
  });
  const backgrounds = [];
  const avatarClasses = '.phone-chat-entry-avatar,.phone-status-avatar,.phone-call-avatar';
  // A custom wall image may live in a CSS variable, not an img. If the
  // editor's image cannot decode, keep the gradient rather than a blank wall.
  const wallpaper = root.style.getPropertyValue('--chat-wallpaper');
  const customWall = wallpaper.match(/url\((["']?)(data:image\/(?!svg\+xml)[^)'"]+)\1\)/i);
  if (customWall) {
    try {
      const resolved = await loader.get(customWall[2]);
      root.style.setProperty('--chat-wallpaper', wallpaper.replace(customWall[0], 'url("' + resolved + '")'));
    } catch {
      checkAbort(signal);
      root.style.setProperty('--chat-wallpaper', wallpaper.replace(customWall[0], 'linear-gradient(transparent, transparent)'));
      warnings.push('Duvar kâğıdı yüklenemedi; renkli arka plan kullanıldı.');
    }
  }
  for (const element of root.querySelectorAll('[style]')) {
    // Phone/home avatars sometimes use an inline background image.
    const style = element.style.backgroundImage;
    const match = /^url\(["']?(.*?)["']?\)$/.exec(style);
    if (!match) continue;
    backgrounds.push({ element, source: match[1] }); element.style.backgroundImage = 'none';
  }
  let failed = 0;
  const queue = entries.map(({ image, source }) => async () => {
    checkAbort(signal);
    try {
      if (!source) throw new Error('Görsel yok.');
      image.src = await loader.get(source);
      if (image.decode) await withTimeout(image.decode(), signal);
    } catch { checkAbort(signal); failed++; replaceBrokenImage(image); }
  }).concat(backgrounds.map(({ element, source }) => async () => {
    checkAbort(signal);
    try { const url = await loader.get(source); element.style.backgroundImage = 'url("' + url.replaceAll('"', '%22') + '")'; }
    catch {
      checkAbort(signal); failed++;
      if (element.matches(avatarClasses)) {
        element.classList.remove('has-image');
        if (!element.textContent.trim()) {
          const row = element.closest('button');
          const title = row?.querySelector('.phone-chat-entry-title,.phone-status-title,.phone-call-name')?.textContent || '?';
          element.textContent = title.trim()[0]?.toLocaleUpperCase('tr-TR') || '?';
        }
      }
    }
  }));
  // Limit concurrent media decodes; repeated avatar URLs are deduplicated.
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
    while (next < queue.length) await queue[next++]();
  }));
  // Explicit inline box avoids html2canvas dropping anonymous flex text
  // (e.g. initials underneath unavailable avatar images).
  for (const avatar of root.querySelectorAll('.msg-avatar,.header-avatar,' + avatarClasses)) {
    if (avatar.querySelector('img') || avatar.classList.contains('has-image')) continue;
    for (const child of [...avatar.childNodes]) {
      if (child.nodeType !== Node.TEXT_NODE || !child.textContent.trim()) continue;
      const span = document.createElement('span');
      span.textContent = child.textContent;
      child.replaceWith(span);
    }
  }
  if (failed) warnings.push(failed + ' görsel yüklenemedi; çıktıda yer tutucu kullanıldı.');
}

async function canvasBlob(canvas) {
  const blob = await new Promise((resolve, reject) => {
    try { canvas.toBlob(resolve, 'image/png'); } catch (error) { reject(error); }
  });
  if (!blob?.size) throw new Error('PNG yazılamadı. Daha küçük bir çıktı seçin.');
  return blob;
}

function createStage() {
  const host = document.createElement('div');
  host.className = 'export-stage'; host.setAttribute('aria-hidden', 'true'); host.inert = true;
  document.body.append(host); return host;
}

/** Prepare geometry first; pages contain 0-based [start,end) slices. */
export async function prepareExport(options, { signal } = {}) {
  checkAbort(signal);
  const source = document.querySelector('.app-container .phone') || document.querySelector('.phone:not(.exporting)');
  if (!source) throw new Error('Telefon görünümü bulunamadı.');
  const sourceWidth = Math.round(source.offsetWidth || source.getBoundingClientRect().width);
  const portraitWeb = source.dataset.deviceProfile === 'web' && options.scope !== 'screen' &&
    (options.format === '9:16' || options.format === '4:5');
  // An explicitly portrait output focuses on the chat rather than padding a
  // landscape canvas. Its font, status bar, bubble style and custom colors stay.
  const width = portraitWeb ? Math.min(sourceWidth, 400) : sourceWidth;
  const height = Math.round(source.offsetHeight || source.getBoundingClientRect().height);
  if (!width || !height) throw new Error('Telefon görünümü henüz hazır değil.');
  const host = createStage(), local = new AbortController();
  const onAbort = () => local.abort(); signal?.addEventListener('abort', onAbort, { once: true });
  const media = createMediaLoader(local.signal), warnings = [], screen = options.scope === 'screen';
  let model, plan, disposed = false, rendering = false, disposeRequested = false;
  function release() { host.remove(); media.dispose(); signal?.removeEventListener('abort', onAbort); }
  function dispose() {
    if (disposed) return;
    disposed = true; local.abort(); disposeRequested = true;
    if (!rendering) release();
  }
  try {
    model = screen ? cloneScreen(source) : buildConversation(source, options);
    if (portraitWeb) warnings.push('Dikey masaüstü çıktısında sohbet odaklanır; yan liste yer almaz.');
    if (model.snapshot?.omitted) warnings.push(model.snapshot.omitted + ' mesaj senaryo kuralları nedeniyle gösterilmedi.');
    if (model.snapshot?.parserIssueCount) warnings.push('Senaryoda ' + model.snapshot.parserIssueCount + ' doğrulama bildirimi var.');
    const phone = model.phone;
    setSize(phone, width, screen ? height : 'auto'); host.append(phone);
    if (document.fonts?.ready) {
      try { await withTimeout(document.fonts.ready, local.signal); }
      catch { checkAbort(local.signal); warnings.push('Yazı tipi yüklenemedi; cihaz yazı tipi kullanıldı.'); }
    }
    await prepareMedia(phone, local.signal, media, warnings);
    checkAbort(local.signal);
    const scale = Number(options.scale) === 1 ? 1 : 2;
    if (screen) {
      model.restoreScroll();
      const pixelWidth = Math.ceil(width * scale), pixelHeight = Math.ceil(height * scale);
      if (pixelWidth > DEFAULT_EXPORT_LIMITS.maxDimension || pixelHeight > DEFAULT_EXPORT_LIMITS.maxDimension ||
          pixelWidth * pixelHeight > DEFAULT_EXPORT_LIMITS.maxPixels) {
        throw new ExportPlanError('CANVAS_LIMIT', 'Bu ekran görüntüsü cihaz için çok büyük. Daha düşük çözünürlük deneyin.', { suggestion: 'lower-scale' });
      }
      plan = { pages: [{ start: 0, end: 0, width, height, pixelWidth, pixelHeight }], fallback: false, scale };
    } else {
      const computed = getComputedStyle(model.chat);
      const contentPadding = (parseFloat(computed.paddingTop) || 0) + (parseFloat(computed.paddingBottom) || 0) + (model.divider ? outerHeight(model.divider) : 0);
      const headerHeight = (model.status ? outerHeight(model.status) : 0) + (model.header ? outerHeight(model.header) : 0);
      plan = planExportPages({ width, headerHeight, contentPadding, rows: model.elements.map((element, index) => ({ height: outerHeight(element), index })), format: options.format, scale });
      model.chat.replaceChildren(...(model.divider ? [model.divider] : []));
    }
    async function renderPage(index, { signal: pageSignal } = {}) {
      checkAbort(local.signal); checkAbort(pageSignal);
      if (disposed || rendering) throw new Error('Çıktı oturumu meşgul veya kapalı.');
      const page = plan.pages[index];
      if (!page) throw new Error('Geçersiz çıktı sayfası.');
      rendering = true;
      let canvas;
      try {
        host.dataset.exportPageIndex = String(index);
        setSize(model.phone, page.width, page.height);
        if (screen) model.restoreScroll();
        else {
          model.chat.replaceChildren(...(model.divider ? [model.divider] : []), ...model.elements.slice(page.start, page.end));
          model.chat.scrollTop = 0;
        }
        // Avoid cloning editor panels/live chat into html2canvas's internal
        // document. Only the stage and stylesheet elements are required.
        canvas = await html2canvas(model.phone, {
          width: page.width, height: page.height, scale: plan.scale,
          backgroundColor: null, useCORS: true, allowTaint: false, logging: false,
          imageTimeout: MEDIA_TIMEOUT_MS,
          ignoreElements: element => element.parentElement === document.body && element !== host && !['STYLE', 'LINK'].includes(element.tagName),
        });
        checkAbort(local.signal); checkAbort(pageSignal);
        const blob = await canvasBlob(canvas);
        checkAbort(local.signal); checkAbort(pageSignal);
        return blob;
      } finally {
        if (canvas) { canvas.width = 0; canvas.height = 0; }
        rendering = false;
        if (!screen && model.chat) model.chat.replaceChildren(...(model.divider ? [model.divider] : []));
        if (disposeRequested) release();
      }
    }
    return { ...plan, warnings, messageCount: model.messageCount, renderPage, dispose };
  } catch (error) { dispose(); throw error; }
}


/** A bounded 9:16 viewport renderer shared by the video experiment.
 * The caller owns each returned canvas and must release its pixel buffer.
 * Detached templates freeze the header/appearance while the scene is captured;
 * neither the real chat DOM nor its scroll position is modified.
 */
export async function createVideoFrameRenderer({ width, height, signal } = {}) {
  checkAbort(signal);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0 ||
      width * height > DEFAULT_EXPORT_LIMITS.maxPixels || width * 16 !== height * 9) throw new Error('Video görüntü boyutu geçersiz.');
  // Resolution changes pixel density, not the visible conversation or typography.
  const viewportWidth = 360, viewportHeight = 640, pixelScale = width / viewportWidth;
  const live = document.querySelector('.app-container .phone') || document.querySelector('.phone:not(.exporting)');
  if (!live) throw new Error('Telefon görünümü bulunamadı.');
  // Copy only the small phone chrome, never the potentially huge live history.
  const template = live.cloneNode(false);
  const statusBar = live.querySelector('.status-bar')?.cloneNode(true);
  const detail = live.querySelector('.phone-chat-detail')?.cloneNode(false) || document.createElement('section');
  detail.classList.add('phone-view', 'phone-chat-detail');
  const header = live.querySelector('.chat-header')?.cloneNode(true);
  const body = live.querySelector('.chat-body')?.cloneNode(false) || document.createElement('div');
  body.classList.add('chat-body');
  const day = live.querySelector('.day-divider')?.cloneNode(true);
  if (day) body.append(day);
  if (statusBar) template.append(statusBar);
  if (header) detail.append(header);
  detail.append(body); template.append(detail);
  removeUi(template);

  const subtitle = state.get('group')?.subtitle || '';
  const showMembers = !!state.get('settings')?.showMembers;
  const people = state.get('people') || {};
  const avatars = new Map(Object.entries(people).map(([name, person]) => [name, String(person?.avatar || '').trim()]));
  const host = createStage(), warnings = [];
  if (template.dataset.deviceProfile === 'web') warnings.push('9:16 videoda masaüstü sohbet görünümü yan liste olmadan kaydedilir.');
  const local = new AbortController(), onAbort = () => local.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  // Bound accepted remote/data media as well as the caller's raw frames.
  // Oversized media uses the existing safe placeholder and warning.
  const media = createMediaLoader(local.signal, {
    maxSinglePixels: 4_000_000, maxTotalPixels: 8_000_000, maxTotalBytes: 16 * 1024 * 1024,
  });
  let disposed = false, rendering = false;
  function release() {
    host.remove(); media.dispose();
    signal?.removeEventListener('abort', onAbort);
  }
  function dispose() {
    if (disposed) return;
    disposed = true; local.abort();
    if (!rendering) release();
  }
  function addTyping(model, speaker) {
    const row = document.createElement('div');
    row.className = 'typing-row export-typing-row';
    const avatar = document.createElement('div');
    avatar.className = 'msg-avatar';
    const initial = document.createElement('span');
    initial.textContent = (speaker[0] || '?').toLocaleUpperCase('tr-TR');
    avatar.append(initial);
    if (avatars.get(speaker)) {
      const img = document.createElement('img');
      img.src = avatars.get(speaker); img.alt = speaker;
      avatar.append(img);
    }
    const bubble = document.createElement('div');
    bubble.className = 'typing-bubble';
    for (let i = 0; i < 3; i++) {
      const dot = document.createElement('span');
      dot.className = 'typing-dot'; bubble.append(dot);
    }
    row.append(avatar, bubble); model.chat.append(row);
  }
  try {
    if (document.fonts?.ready) {
      try { await withTimeout(document.fonts.ready, local.signal); }
      catch { checkAbort(local.signal); warnings.push('Yazı tipi yüklenemedi; cihaz yazı tipi kullanıldı.'); }
    }
    checkAbort(local.signal);
    return {
      warnings,
      dispose,
      async renderFrame(snapshot, { typing = null, members = [], signal: frameSignal } = {}) {
        checkAbort(local.signal); checkAbort(frameSignal);
        if (disposed || rendering) throw new Error('Video görüntü oturumu meşgul veya kapalı.');
        rendering = true;
        let canvas;
        try {
          const model = buildConversation(template, { scope: 'all', snapshot });
          model.phone.classList.add('export-video', 'export-portrait');
          const status = model.header?.querySelector('.header-status');
          if (status) {
            status.classList.toggle('is-typing', !!typing);
            status.textContent = typing ? typing + ' yazıyor…' : showMembers ? [...members, 'Sen'].join(', ') : subtitle;
          }
          if (typing) addTyping(model, typing);
          setSize(model.phone, viewportWidth, viewportHeight);
          host.replaceChildren(model.phone);
          await prepareMedia(model.phone, local.signal, media, warnings);
          checkAbort(local.signal); checkAbort(frameSignal);
          model.chat.scrollTop = model.chat.scrollHeight;
          canvas = await html2canvas(model.phone, {
            width: viewportWidth, height: viewportHeight, scale: pixelScale,
            backgroundColor: null, useCORS: true, allowTaint: false, logging: false,
            imageTimeout: MEDIA_TIMEOUT_MS,
            ignoreElements: element => element.parentElement === document.body && element !== host && !['STYLE', 'LINK'].includes(element.tagName),
          });
          checkAbort(local.signal); checkAbort(frameSignal);
          if (canvas.width !== width || canvas.height !== height) throw new Error('Video görüntü boyutu oluşturulamadı.');
          return canvas;
        } catch (error) {
          if (canvas) { canvas.width = 0; canvas.height = 0; }
          throw error;
        } finally {
          rendering = false;
          host.replaceChildren();
          if (disposed) release();
        }
      },
    };
  } catch (error) { dispose(); throw error; }
}
