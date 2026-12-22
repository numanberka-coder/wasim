import { openModal } from './modal.js';
import { createExportSnapshot } from '../features/export-snapshot.js';
import { prepareExport } from '../features/export-renderer.js';
import { createImageZip } from '../features/export-zip.js';
import { getVideoCapabilities, getVideoExportPlan, recordSceneVideo, VIDEO_QUALITIES } from '../features/video-experiment.js';
import { createSceneTimeline } from '../features/timeline.js';
import { suspendPlaybackForExport } from '../features/player.js';

const trNumber = (value, maximumFractionDigits = 3) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits }).format(value);
const seconds = ms => trNumber(ms / 1000);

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
export function openImageExport({ onSuccess, onUsage, videoRange = null, onCleanRecord } = {}) {
  if (currentDialog) return currentDialog;
  const snapshot = createExportSnapshot();
  const count = snapshot.messageCount;
  // Keep the scene that belongs to this sheet; the phone preview is never
  // advanced or rebuilt to generate any frame of the video.
  const videoTimeline = createSceneTimeline();
  const videoCapabilities = getVideoCapabilities();
  const imageMode = button('exportModeImage', 'Görsel');
  const videoMode = button('exportModeVideo', 'Video');
  const modeRow = el('div', { class: 'export-mode', role: 'group', 'aria-label': 'Çıktı türü' }, [imageMode, videoMode]);
  const videoScope = select('videoScope', [['full', 'Tam sahne'], ['range', 'Zaman aralığı']]);
  videoScope.value = videoRange ? 'range' : 'full';
  const videoInput = (id, value) => el('input', {
    id, type: 'number', min: 0, max: videoTimeline.durationMs / 1000, step: '0.001', value, inputmode: 'decimal',
    'aria-describedby': 'videoEstimate',
  });
  const videoStart = videoInput('videoRangeStart', (videoRange?.startMs ?? 0) / 1000);
  const videoEnd = videoInput('videoRangeEnd', (videoRange?.endMs ?? videoTimeline.durationMs) / 1000);
  const videoRangeFields = el('div', { class: 'export-range' }, [
    field('videoRangeStart', 'Başlangıç (sn)', videoStart),
    field('videoRangeEnd', 'Bitiş (sn)', videoEnd),
  ]);
  const videoQuality = select('videoQuality', VIDEO_QUALITIES.map(item => [item.id, `${item.width} × ${item.height} px`]));
  const videoFormat = select('videoFormat', videoCapabilities.formats.map(item => [item.mimeType, item.label]));
  const videoEstimate = el('p', { id: 'videoEstimate', class: 'export-hint', role: 'status', 'aria-live': 'polite' });
  const videoGenerate = button('videoGenerate', 'Videoyu oluştur', false);
  videoGenerate.type = 'submit';
  const videoCancel = button('videoCancel', 'İptal et');
  videoCancel.hidden = true;
  const videoFallbackPng = button('videoFallbackPng', 'Seri PNG');
  const videoFallbackRecord = button('videoFallbackRecord', 'Temiz kayıt');
  videoFallbackRecord.hidden = typeof onCleanRecord !== 'function';
  const videoFallback = el('div', { id: 'videoFallback', class: 'export-video-fallback', 'aria-label': 'Alternatif çıktı seçenekleri' }, [
    el('p', { class: 'export-hint', text: 'Alternatif çıktı' }),
    el('div', { class: 'export-action-row' }, [videoFallbackPng, videoFallbackRecord]),
  ]);
  videoFallback.hidden = true;
  const videoForm = el('form', { class: 'export-options', novalidate: '', 'aria-label': 'Video seçenekleri' }, [
    field('videoScope', 'Kapsam', videoScope),
    videoRangeFields,
    el('div', { class: 'export-video-fields' }, [
      field('videoQuality', 'Çözünürlük', videoQuality),
      field('videoFormat', 'Video biçimi', videoFormat),
    ]),
    videoEstimate,
    el('p', { id: 'videoSupport', class: videoCapabilities.supported ? 'export-hint' : 'export-warning', role: 'status',
      text: videoCapabilities.supported
        ? '9:16 · Sessiz. Kayıt gerçek zamanlıdır; sekmeyi açık tutun. Oynatma varsa duraklatılır; konum korunur.'
        : videoCapabilities.reason || 'Bu tarayıcı video kaydını desteklemiyor. Görsel çıktı alabilirsiniz.' }),
    el('div', { class: 'export-action-row' }, [videoGenerate, videoCancel]),
  ]);
  videoForm.hidden = true;
  const previewVideo = el('video', { id: 'videoPreview', class: 'export-video-preview', controls: '', playsinline: '', preload: 'metadata', 'aria-label': 'Kaydedilen video önizlemesi' });
  const videoDetails = el('p', { id: 'videoDetails', class: 'export-hint' });
  const videoDownload = button('videoDownload', 'Videoyu indir', false);
  const videoOutput = el('section', { id: 'videoOutput', class: 'export-result', 'aria-label': 'Video önizlemesi' }, [
    previewVideo, videoDetails, el('div', { class: 'export-action-row' }, [videoDownload]),
  ]);
  videoOutput.hidden = true;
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
  const body = el('div', { class: 'image-export-body' }, [modeRow, form, videoForm, progressBar, status, error, videoFallback, warning, output, videoOutput]);
  let session = null, active = null, page = 0, previewBlob = null, previewUrl = null, timestamp = '';
  let closed = false, mode = videoRange ? 'video' : 'image', videoResult = null, videoUrl = null;
  let plannedVideo = null, plannedVideoKey = null, videoPlanError = '';
  // While an aborted recording releases tracks and canvases, do not let the
  // same sheet start a second export; late results are ignored.
  let pendingVideo = null;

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
  function disposeVideo() {
    const url = videoUrl;
    videoUrl = null;
    videoResult = null;
    if (url) {
      if (!previewVideo.paused) previewVideo.pause();
      previewVideo.removeAttribute('src');
      previewVideo.load();
      URL.revokeObjectURL(url);
    }
    videoDetails.textContent = '';
    videoOutput.hidden = true;
  }
  function disposeOutputs() {
    disposeSession();
    disposeVideo();
  }
  function clearError() {
    error.hidden = true;
    error.textContent = '';
  }
  function showError(err) {
    const suggestions = { long: 'Görsel oranında Uzun PNG seçip yeniden deneyin.', 'lower-scale': 'Çözünürlükte Düşük bellek (1×) seçip yeniden deneyin.' };
    error.textContent = [err?.message || (mode === 'video' ? 'Video hazırlanamadı.' : 'Görsel hazırlanamadı.'), suggestions[err?.suggestion]].filter(Boolean).join(' ');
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
  function refreshVideoPlan() {
    if (!videoCapabilities.supported) {
      videoEstimate.textContent = '';
      return null;
    }
    const ranged = videoScope.value === 'range';
    const startMs = ranged ? Math.round(videoStart.valueAsNumber * 1000) : 0;
    const endMs = ranged ? Math.round(videoEnd.valueAsNumber * 1000) : videoTimeline.durationMs;
    const quality = videoQuality.value;
    videoStart.setAttribute('aria-invalid', String(ranged && (!Number.isSafeInteger(startMs) || startMs < 0 || startMs > videoTimeline.durationMs || startMs > endMs)));
    videoEnd.setAttribute('aria-invalid', String(ranged && (!Number.isSafeInteger(endMs) || endMs > videoTimeline.durationMs || endMs < startMs || (endMs === startMs && videoTimeline.durationMs > 0))));
    const key = `${startMs}:${endMs}:${quality}`;
    if (key !== plannedVideoKey) {
      plannedVideoKey = key;
      plannedVideo = null;
      videoPlanError = '';
      try {
        plannedVideo = getVideoExportPlan(videoTimeline, { startMs, endMs, quality });
      } catch (err) {
        videoPlanError = err?.message || 'Video aralığı oluşturulamadı.';
      }
    }
    videoEstimate.className = plannedVideo ? 'export-video-estimate' : 'export-warning';
    if (plannedVideo) {
      const { width, height, fps, durationMs, sceneDurationMs } = plannedVideo;
      const hold = durationMs - sceneDurationMs;
      videoEstimate.textContent = `${width} × ${height} px · ${fps} FPS hedef · Yaklaşık ${seconds(durationMs)} sn` +
        (hold > 0 ? ` (son kare +${seconds(hold)} sn)` : '');
    } else {
      videoEstimate.textContent = `Sahne: ${seconds(videoTimeline.durationMs)} sn. ${videoPlanError}`;
    }
    return plannedVideo;
  }
  function refreshButtons() {
    const busy = !!active || !!pendingVideo;
    imageMode.disabled = videoMode.disabled = busy;
    imageMode.setAttribute('aria-pressed', String(mode === 'image'));
    videoMode.setAttribute('aria-pressed', String(mode === 'video'));
    form.hidden = mode !== 'image';
    videoForm.hidden = mode !== 'video';
    const plan = mode === 'video' ? refreshVideoPlan() : null;
    const ranged = videoScope.value === 'range';
    videoRangeFields.hidden = !ranged;
    videoScope.disabled = videoQuality.disabled = busy || !videoCapabilities.supported;
    videoStart.disabled = videoEnd.disabled = videoScope.disabled || !ranged;
    videoFormat.disabled = busy || !videoCapabilities.supported || !videoFormat.options.length;
    videoGenerate.disabled = videoFormat.disabled || !plan;
    videoGenerate.textContent = videoResult ? 'Yeniden oluştur' : !error.hidden && mode === 'video' ? 'Yeniden dene' : 'Videoyu oluştur';
    videoCancel.hidden = !active || mode !== 'video';
    videoFallback.hidden = busy || mode !== 'video' || (videoCapabilities.supported && !!plan && error.hidden);
    videoFallbackPng.disabled = busy;
    videoFallbackRecord.disabled = busy;
    videoDownload.disabled = busy || !videoResult;
    videoForm.setAttribute('aria-busy', String(busy));
    videoOutput.setAttribute('aria-busy', String(busy));
    scope.disabled = scale.disabled = busy;
    generate.disabled = busy || (scope.value === 'range' && count === 0) || (scope.value === 'all' && !snapshot.rows.length);
    cancel.hidden = !active || mode !== 'image';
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
    if (closed || active || pendingVideo) return null;
    clearError();
    const job = new AbortController();
    active = job;
    refreshButtons();
    showProgress(text);
    // Keep a visible cancellation target for keyboard users after disabling submit.
    (mode === 'video' ? videoCancel : cancel).focus({ preventScroll: true });
    return job;
  }
  function isActive(job) { return !closed && active === job && !job.signal.aborted; }
  function finish(job, text = '') {
    if (!isActive(job)) return;
    active = null;
    idleProgress(text);
    refreshButtons();
    if (document.activeElement === cancel || document.activeElement === videoCancel || !body.contains(document.activeElement)) {
      const target = mode === 'video' ? (videoResult ? videoDownload : videoGenerate) : (previewBlob ? download : generate);
      if (!target.disabled) target.focus({ preventScroll: true });
    }
  }
  function stop({ closing = false } = {}) {
    active?.abort();
    active = null;
    disposeOutputs();
    if (!closing) {
      clearError();
      if (pendingVideo) showProgress('İptal ediliyor. Projeniz değişmedi.');
      else idleProgress('İptal edildi. Projeniz değişmedi.');
      refreshButtons();
      const target = mode === 'video' ? videoGenerate : generate;
      if (!target.disabled) target.focus({ preventScroll: true });
    }
  }
  function updateOptions() {
    if (active || closed || pendingVideo) return;
    disposeOutputs();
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
    if (active || closed || pendingVideo || mode !== 'image') return;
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

  function switchMode(nextMode) {
    if (active || pendingVideo || closed || nextMode === mode) return;
    disposeOutputs();
    clearError();
    idleProgress();
    mode = nextMode;
    refreshButtons();
    (mode === 'video' ? videoMode : imageMode).focus({ preventScroll: true });
  }

  async function generateVideo(event) {
    event.preventDefault();
    if (closed || active || pendingVideo || mode !== 'video' || !videoCapabilities.supported || !videoFormat.value) return;
    const plan = refreshVideoPlan();
    if (!plan) return;
    disposeOutputs();
    const job = begin('Video hazırlanıyor…');
    if (!job) return;
    pendingVideo = job;
    refreshButtons();
    let restorePlayback = () => {};
    try {
      restorePlayback = suspendPlaybackForExport();
      const result = await recordSceneVideo({
        timeline: videoTimeline, startMs: plan.startMs, endMs: plan.endMs, quality: videoQuality.value,
        mimeType: videoFormat.value, signal: job.signal,
        onProgress(info) {
          if (!isActive(job)) return;
          const { phase, current, total, elapsedMs, durationMs } = info;
          if (phase === 'recording') {
            const targetMs = durationMs || plan.durationMs;
            const elapsed = Number.isFinite(elapsedMs) ? Math.min(elapsedMs, targetMs) : null;
            const elapsedLabel = elapsed === null ? '' : ' · ' + (elapsed / 1000).toFixed(1).replace('.', ',') + ' / ' + seconds(targetMs) + ' sn';
            showProgress('Video kaydı' + elapsedLabel, current, total);
          } else {
            showProgress(total > 0 ? `Kareler hazırlanıyor · ${current} / ${total}` : 'Kareler hazırlanıyor…', current, total);
          }
        },
      });
      if (!isActive(job)) return;
      if (!result.blob?.size) throw new Error('Boş video üretildi. Yeniden deneyin.');
      const mimeType = result.mimeType || result.blob.type;
      if (!/^video\/(mp4|webm)(?:;|$)/i.test(mimeType)) throw new Error('Bu video biçimi indirilemiyor.');
      videoResult = { ...result, mimeType };
      videoUrl = URL.createObjectURL(result.blob);
      previewVideo.src = videoUrl;
      videoOutput.hidden = false;
      const extension = mimeType.toLowerCase().startsWith('video/mp4') ? 'MP4' : 'WebM';
      const size = trNumber(result.blob.size / 1048576, 2);
      const dimensions = result.width && result.height ? `${result.width} × ${result.height} px · ` : '';
      const duration = Number.isFinite(result.durationMs) ? ' · Hedef ' + seconds(result.durationMs) + ' sn' : '';
      videoDetails.textContent = `${dimensions}${extension} · ${size} MB${duration}`;
      const warnings = Array.from(new Set(result.warnings || []));
      warning.replaceChildren(...warnings.map(text => el('p', { text })));
      warning.hidden = !warnings.length;
      onUsage?.('video-ready', { scope: videoScope.value, format: extension.toLowerCase(), durationMs: result.durationMs });
      pendingVideo = null;
      finish(job, 'Video hazır.');
      videoOutput.scrollIntoView?.({ block: 'nearest' });
    } catch (err) {
      if (!isActive(job)) return;
      disposeVideo();
      showError(err);
      pendingVideo = null;
      finish(job);
    } finally {
      // The engine's promise settles only after recorder/renderer cleanup.
      // Restore only the suspension this job owns, even on close or abort.
      restorePlayback();
      if (pendingVideo === job) {
        pendingVideo = null;
        if (!closed) {
          idleProgress('İptal edildi. Projeniz değişmedi.');
          refreshButtons();
          if (!active && mode === 'video' && !videoGenerate.disabled) videoGenerate.focus({ preventScroll: true });
        }
      }
    }
  }

  imageMode.addEventListener('click', () => switchMode('image'));
  videoMode.addEventListener('click', () => switchMode('video'));
  videoForm.addEventListener('submit', generateVideo);
  for (const control of [videoScope, videoQuality, videoFormat, videoStart, videoEnd]) control.addEventListener('change', updateOptions);
  videoStart.addEventListener('input', updateOptions);
  videoEnd.addEventListener('input', updateOptions);
  videoFallbackPng.addEventListener('click', () => {
    if (closed || active || pendingVideo) return;
    scope.value = 'all';
    format.value = '9:16';
    scale.value = '1';
    switchMode('image');
    generate.focus({ preventScroll: true });
  });
  videoFallbackRecord.addEventListener('click', () => {
    if (closed || active || pendingVideo || typeof onCleanRecord !== 'function') return;
    modal.close('record');
    onCleanRecord();
  });
  videoCancel.addEventListener('click', () => stop());
  previewVideo.addEventListener('error', () => {
    if (!closed && videoUrl && videoResult && mode === 'video') {
      showError(new Error('Tarayıcı bu videoyu önizleyemiyor. Dosyayı yine de indirebilirsiniz.'));
      refreshButtons();
    }
  });
  videoDownload.addEventListener('click', () => {
    if (!videoResult || active || pendingVideo) return;
    try {
      const ext = videoResult.mimeType.toLowerCase().startsWith('video/mp4') ? 'mp4' : 'webm';
      downloadBlob(videoResult.blob, `sohbet-${Date.now()}.${ext}`);
      onUsage?.('download-video', { format: ext });
      idleProgress('Video indirilmeye hazır.');
    } catch (err) { showError(err); }
  });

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
  (mode === 'video' ? (videoScope.disabled ? videoMode : videoScope) : scope).focus({ preventScroll: true });
  return modal;
}
