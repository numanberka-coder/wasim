import { openModal } from './modal.js';
import { createExportSnapshot } from '../features/export-snapshot.js';
import { prepareExport } from '../features/export-renderer.js';
import { createImageZip } from '../features/export-zip.js';

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}
function select(id, options) {
  return el('select', { id }, options.map(([value, text]) => el('option', { value, text })));
}
function field(id, name, control) {
  return el('div', { class: 'export-field' }, [el('label', { for: id, text: name }), control]);
}
function button(id, text, secondary = true) {
  return el('button', { id, type: 'button', text, ...(secondary ? { class: 'secondary' } : {}) });
}

function canShare() {
  try {
    return typeof navigator.share === 'function' && !!navigator.canShare?.({
      files: [new File([new Blob()], 'sohbet.png', { type: 'image/png' })],
    });
  } catch { return false; }
}

function pageFilename(index, total, timestamp) {
  const serial = total > 1 ? '-' + String(index + 1).padStart(Math.max(2, String(total).length), '0') : '';
  return 'sohbet-' + timestamp + serial + '.png';
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = el('a', { href: url, download: filename });
  document.body.append(link);
  try { link.click(); }
  finally {
    link.remove();
    // Wait for the browser to hand off the download (including iOS).
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
}

let currentDialog = null;

/** Non-mutating image export sheet. Only the visible preview page's PNG is
 * retained; additional pages are rendered on demand or serially into a ZIP. */
export function openImageExport({ onSuccess, onUsage } = {}) {
  if (currentDialog) return currentDialog;
  const snapshot = createExportSnapshot();
  const count = snapshot.messageCount;
  const scope = select('exportScope', [
    ['screen', 'Mevcut ekran'],
    ['all', 'Tüm konuşma'],
    ['range', 'Mesaj aralığı'],
  ]);
  const format = select('exportFormat', [
    ['long', 'Uzun PNG'],
    ['9:16', '9:16 · Hikâye'],
    ['4:5', '4:5 · Gönderi'],
  ]);
  const formatField = field('exportFormat', 'Görsel oranı', format);
  const scale = select('exportScale', [['2', 'Normal (2×)'], ['1', 'Düşük bellek (1×)']]);
  const scaleField = field('exportScale', 'Çözünürlük', scale);
  const start = el('input', { id: 'exportRangeStart', type: 'number', min: 1, max: count, step: 1, value: 1, inputmode: 'numeric' });
  const end = el('input', { id: 'exportRangeEnd', type: 'number', min: 1, max: count, step: 1, value: Math.max(1, count), inputmode: 'numeric' });
  const rangeFields = el('div', { class: 'export-range' }, [
    field('exportRangeStart', 'İlk mesaj', start), field('exportRangeEnd', 'Son mesaj', end),
  ]);
  const countLabel = el('p', { id: 'exportMessageCount', class: 'export-hint', role: 'status' });
  const generate = button('exportGenerate', 'Önizle', false);
  const cancel = button('exportCancel', 'İptal et');
  cancel.hidden = true;
  const form = el('form', { class: 'export-options', novalidate: '', 'aria-label': 'Çıktı seçenekleri' }, [
    field('exportScope', 'Kapsam', scope), formatField, scaleField, rangeFields, countLabel,
    el('div', { class: 'export-action-row' }, [generate, cancel]),
  ]);
  generate.type = 'submit';

  const progressBar = el('progress', { id: 'exportProgress', 'aria-label': 'Çıktı hazırlama ilerlemesi' });
  progressBar.hidden = true;
  const status = el('p', { id: 'exportStatus', class: 'export-hint', role: 'status', 'aria-live': 'polite' });
  const error = el('p', { id: 'exportError', class: 'export-error', role: 'alert' });
  error.hidden = true;
  const warning = el('div', { id: 'exportWarnings', class: 'export-warning', role: 'status' });
  warning.hidden = true;
  const preview = el('img', { class: 'export-preview', alt: 'Görsel önizleme' });
  preview.hidden = true;
  const pageStatus = el('span', { id: 'exportPageStatus', role: 'status', 'aria-live': 'polite' });
  const prev = button('exportPrev', '← Önceki');
  const next = button('exportNext', 'Sonraki →');
  const pageNav = el('div', { class: 'export-page-nav' }, [prev, pageStatus, next]);
  const download = button('exportDownload', 'PNG indir', false);
  const downloadAll = button('exportDownloadAll', 'Seriyi ZIP indir');
  const copy = button('exportCopy', 'Panoya kopyala');
  const share = button('exportShare', 'Paylaş');
  const output = el('section', { id: 'exportOutput', class: 'export-result', 'aria-label': 'Görsel önizleme' }, [
    preview, pageNav, el('div', { class: 'export-action-row export-downloads' }, [download, downloadAll, copy, share]),
  ]);
  output.hidden = true;
  const body = el('div', { class: 'image-export-body' }, [form, progressBar, status, error, warning, output]);
  let session = null, active = null, page = 0, previewBlob = null, previewUrl = null, timestamp = '';
  let closed = false;

  function revokePreview() {
    preview.removeAttribute('src');
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    previewBlob = null;
    preview.hidden = true;
  }
  function disposeSession() {
    revokePreview();
    session?.dispose();
    session = null;
    output.hidden = true;
    warning.hidden = true;
    warning.replaceChildren();
  }
  function clearError() {
    error.hidden = true;
    error.textContent = '';
  }
  function showError(err) {
    const suggestions = { long: 'Görsel oranında Uzun PNG seçip yeniden deneyin.', 'lower-scale': 'Çözünürlükte Düşük bellek (1×) seçip yeniden deneyin.' };
    error.textContent = [err?.message || 'Görsel hazırlanamadı.', suggestions[err?.suggestion]].filter(Boolean).join(' ');
    error.hidden = false;
  }
  function refreshCount() {
    const isScreen = scope.value === 'screen';
    const isRange = scope.value === 'range';
    formatField.hidden = isScreen;
    format.disabled = isScreen || !!active;
    rangeFields.hidden = !isRange;
    start.disabled = end.disabled = !isRange || !!active;
    const from = start.valueAsNumber, to = end.valueAsNumber;
    const valid = Number.isInteger(from) && Number.isInteger(to) && from >= 1 && from <= to && to <= count;
    if (isScreen) countLabel.textContent = 'Telefonun ekrandaki görünümü.';
    else if (isRange) countLabel.textContent = valid
      ? `${count} mesajdan ${to - from + 1} mesaj seçili.`
      : count ? `Aralığı 1–${count} arasında seçin.` : 'Çıktı alınabilecek mesaj yok.';
    else countLabel.textContent = count ? `${count} mesaj` : snapshot.rows.length ? 'Yalnızca sistem olayları.' : 'Çıktı alınabilecek mesaj yok.';
  }
  function refreshButtons() {
    scope.disabled = scale.disabled = !!active;
    generate.disabled = !!active || (scope.value === 'range' && count === 0) || (scope.value === 'all' && !snapshot.rows.length);
    cancel.hidden = !active;
    cancel.disabled = false;
    refreshCount();
    const total = session?.pages.length || 0;
    pageNav.hidden = total < 2;
    pageStatus.textContent = `Sayfa ${previewBlob ? page + 1 : 1} / ${total}`;
    prev.disabled = !!active || !previewBlob || page <= 0;
    next.disabled = !!active || !previewBlob || page >= total - 1;
    download.disabled = !!active || !previewBlob;
    downloadAll.hidden = total < 2;
    downloadAll.disabled = !!active || !previewBlob;
    copy.hidden = !navigator.clipboard?.write || !window.ClipboardItem;
    share.hidden = !canShare();
    share.disabled = copy.disabled = !!active || !previewBlob;
    output.setAttribute('aria-busy', String(!!active));
  }
  function showProgress(text, current, total) {
    status.textContent = text;
    progressBar.hidden = false;
    if (total > 0) {
      progressBar.max = total;
      progressBar.value = current;
    } else progressBar.removeAttribute('value');
  }
  function idleProgress(text = '') {
    status.textContent = text;
    progressBar.hidden = true;
  }
  function begin(text) {
    if (closed || active) return null;
    clearError();
    const job = new AbortController();
    active = job;
    refreshButtons();
    showProgress(text);
    // Keep a visible cancellation target for keyboard users after disabling submit.
    cancel.focus({ preventScroll: true });
    return job;
  }
  function isActive(job) { return !closed && active === job && !job.signal.aborted; }
  function finish(job, text = '') {
    if (!isActive(job)) return;
    active = null;
    idleProgress(text);
    refreshButtons();
    if (document.activeElement === cancel || !body.contains(document.activeElement)) {
      (previewBlob ? download : generate).focus({ preventScroll: true });
    }
  }
  function stop({ closing = false } = {}) {
    active?.abort();
    active = null;
    disposeSession();
    if (!closing) {
      clearError();
      idleProgress('İptal edildi. Projeniz değişmedi.');
      refreshButtons();
      generate.focus({ preventScroll: true });
    }
  }
  function updateOptions() {
    if (active || closed) return;
    disposeSession();
    clearError();
    idleProgress();
    refreshButtons();
  }

  async function showPage(index, job) {
    const total = session.pages.length;
    showProgress(`Sayfa ${index + 1} / ${total} hazırlanıyor…`, index, total);
    output.hidden = false;
    pageStatus.textContent = `Sayfa ${index + 1} / ${total}`;
    const blob = await session.renderPage(index, { signal: job.signal });
    if (!isActive(job)) return false;
    if (!blob?.size) throw new Error('Boş görsel üretildi. Yeniden deneyin.');
    const url = URL.createObjectURL(blob);
    revokePreview();
    previewBlob = blob;
    previewUrl = url;
    page = index;
    preview.src = url;
    preview.alt = `Görsel önizleme · Sayfa ${page + 1} / ${total}`;
    preview.hidden = false;
    return true;
  }

  async function generatePreview(event) {
    event.preventDefault();
    if (active || closed) return;
    clearError();
    const options = { scope: scope.value, format: scope.value === 'screen' ? 'screen' : format.value, scale: Number(scale.value) };
    if (options.scope !== 'screen') options.snapshot = snapshot;
    if ((scope.value === 'range' && !count) || (scope.value === 'all' && !snapshot.rows.length)) return showError(new Error('Çıktı alınabilecek mesaj yok.'));
    if (scope.value === 'range') {
      options.start = start.valueAsNumber;
      options.end = end.valueAsNumber;
      if (![options.start, options.end].every(Number.isInteger) || options.start < 1 ||
          options.end > count || options.start > options.end) {
        showError(new Error(`1–${count} arasında geçerli bir mesaj aralığı seçin.`));
        start.focus();
        return;
      }
    }
    disposeSession();
    const job = begin('Çıktı düzeni hesaplanıyor…');
    if (!job) return;
    try {
      const prepared = await prepareExport(options, { signal: job.signal });
      if (!isActive(job)) { prepared.dispose(); return; }
      session = prepared;
      if (!session.pages.length) throw new Error('Çıktı alınabilecek sayfa yok.');
      page = 0;
      timestamp = Date.now();
      const warnings = [...new Set([
        ...(session.fallback ? ['Uzun PNG güvenli boyut sınırını aştığı için numaralı sayfalara ayrıldı.'] : []),
        ...(session.warnings || []),
      ])];
      warning.replaceChildren(...warnings.map(text => el('p', { text })));
      warning.hidden = warnings.length === 0;
      refreshButtons();
      if (await showPage(0, job)) {
        onSuccess?.({ scope: options.scope, format: options.format, pages: session.pages.length });
        finish(job, session.pages.length === 1 ? '1 sayfa hazır.' : `${session.pages.length} sayfa planlandı · Önizleme hazır.`);
      }
    } catch (err) {
      if (!isActive(job)) return;
      disposeSession();
      showError(err);
      finish(job);
    }
  }

  async function navigate(index) {
    if (active || !session || index < 0 || index >= session.pages.length || index === page) return;
    const job = begin('Sayfa hazırlanıyor…');
    if (!job) return;
    try { if (await showPage(index, job)) finish(job); }
    catch (err) { if (isActive(job)) { showError(err); finish(job); } }
  }

  async function downloadSeries() {
    if (active || !session || session.pages.length < 2) return;
    const job = begin('Seri hazırlanıyor…');
    if (!job) return;
    const total = session.pages.length;
    try {
      const archive = createImageZip({ signal: job.signal });
      for (let index = 0; index < total; index++) {
        if (!isActive(job)) return;
        showProgress(`ZIP · Sayfa ${index + 1} / ${total}`, index, total);
        const blob = index === page && previewBlob ? previewBlob : await session.renderPage(index, { signal: job.signal });
        if (!isActive(job)) return;
        await archive.add(pageFilename(index, total, timestamp), blob);
      }
      if (!isActive(job)) return;
      const zip = archive.finish();
      downloadBlob(zip, `sohbet-${timestamp}-seri.zip`);
      onUsage?.('download-series', { pages: total });
      finish(job, 'Seri indirilmeye hazır.');
    } catch (err) {
      if (isActive(job)) { showError(err); finish(job); }
    }
  }

  form.addEventListener('submit', generatePreview);
  for (const control of [scope, format, scale, start, end]) control.addEventListener('change', updateOptions);
  // Show inclusive range count immediately while typing, not only on blur.
  start.addEventListener('input', updateOptions);
  end.addEventListener('input', updateOptions);
  cancel.addEventListener('click', () => stop());
  prev.addEventListener('click', () => void navigate(page - 1));
  next.addEventListener('click', () => void navigate(page + 1));
  downloadAll.addEventListener('click', () => void downloadSeries());
  download.addEventListener('click', () => {
    if (!previewBlob || active) return;
    try {
      downloadBlob(previewBlob, pageFilename(page, session.pages.length, timestamp));
      onUsage?.('download', { page: page + 1 });
      idleProgress('PNG indirilmeye hazır.');
    } catch (err) { showError(err); }
  });
  copy.addEventListener('click', async () => {
    if (!previewBlob || active) return;
    try {
      await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': previewBlob })]);
      if (!closed) idleProgress('Panoya kopyalandı.');
      onUsage?.('copy');
    } catch { if (!closed) showError(new Error('Panoya kopyalanamadı. PNG olarak indirebilirsiniz.')); }
  });
  share.addEventListener('click', async () => {
    if (!previewBlob || active) return;
    try {
      await navigator.share({ files: [new File([previewBlob], pageFilename(page, session?.pages.length || 1, timestamp), { type: 'image/png' })] });
      onUsage?.('share');
    } catch (err) { if (!closed && err?.name !== 'AbortError') showError(new Error('Paylaşılamadı. PNG olarak indirebilirsiniz.')); }
  });

  const modal = openModal({
    title: 'Çıktı Al',
    bodyNode: body,
    buttons: [{ label: 'Kapat', className: 'secondary' }],
    onClose() { closed = true; stop({ closing: true }); currentDialog = null; },
  });
  modal.card.classList.add('export-modal', 'image-export-modal');
  modal.overlay.classList.add('image-export-overlay');
  currentDialog = modal;
  refreshButtons();
  scope.focus({ preventScroll: true });
  return modal;
}
