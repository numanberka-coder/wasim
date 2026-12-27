// Source pixels never enter the project model. Only explicitly approved
// scalar appearance values leave this modal through its save callback.
import { openModal } from './modal.js';
import { normalizeHex } from '../contrast.js';
import {
  REFERENCE_REGIONS, suggestReferenceColors, estimateReferenceMeasure,
  sanitizeReferencePatch, decodeReferenceImage,
} from '../features/reference-profile.js';

const MEASURES = {
  statusBarHeight: { min: 24, max: 48, step: 1 },
  chatFontSize: { min: 12, max: 18, step: 1 },
  statusBarFontSize: { min: 10, max: 16, step: .5 },
};
const THEME_REGION = { id: 'theme', label: 'Telefon teması', kind: 'theme' };
const node = (tag, className, text) => {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (text) item.textContent = text;
  return item;
};

export function openReferenceProfileWizard({ save }) {
  const body = node('div', 'reference-profile-body');
  body.innerHTML = `
    <p class="reference-note">Görsel yalnızca bu cihazda işlenir. Dosya adı, resim ve konuşmalar kaydedilmez.</p>
    <div class="reference-upload">
      <label for="referenceFile">Ekran görüntüsü (PNG, JPEG veya WebP)</label>
      <input id="referenceFile" type="file" accept="image/png,image/jpeg,image/webp" aria-describedby="referenceFileLimits">
      <p id="referenceFileLimits" class="reference-note">En fazla 20 MB, 24 megapiksel.</p>
      <button type="button" class="secondary" id="referenceDiscard" hidden>Görseli kaldır</button>
      <small id="referenceDimensions"></small>
    </div>
    <section id="referenceMark" class="reference-mark" hidden aria-label="Bölge işaretle">
      <div class="reference-step-heading">
        <h4>1. Bölgeleri örnekle</h4>
        <span id="referenceCount" aria-live="polite">0 öneri</span>
      </div>
      <div class="reference-region-picker">
        <label for="referenceRegion">Örneklenecek alan</label>
        <select id="referenceRegion" aria-describedby="referenceHint"></select>
        <p id="referenceHint" class="reference-note"></p>
      </div>
      <div class="reference-mark-grid">
        <div class="reference-visual">
          <div class="reference-image-stage" aria-label="Referans görüntüsü. Örnek bölgeyi sürükleyerek işaretle.">
            <div class="reference-selection" hidden aria-hidden="true"></div>
          </div>
          <button type="button" class="secondary" id="referenceZoom" aria-pressed="false">Görseli büyüt</button>
        </div>
        <div class="reference-controls">
          <p class="reference-note">Görsel üzerinde sürükle veya kaynak piksel koordinatlarını gir.</p>
          <div class="reference-coords">
            <label for="referenceX">X<input type="number" id="referenceX" min="0" step="1" inputmode="numeric"></label>
            <label for="referenceY">Y<input type="number" id="referenceY" min="0" step="1" inputmode="numeric"></label>
            <label for="referenceWidth">Genişlik<input type="number" id="referenceWidth" min="1" step="1" inputmode="numeric"></label>
            <label for="referenceHeight">Yükseklik<input type="number" id="referenceHeight" min="1" step="1" inputmode="numeric"></label>
          </div>
          <details class="reference-scale-box">
            <summary>Ölçek ve ölçü tahmini</summary>
            <label for="referenceScale">Kaynak piksel / CSS piksel</label>
            <input id="referenceScale" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="Örn. 3" aria-describedby="referenceScaleHint">
            <p id="referenceScaleHint" class="reference-note">Oranı kesin olarak biliyorsan gir; bilinmiyorsa boş bırak. Ölçüler yaklaşık önerilerdir.</p>
          </details>
          <button type="button" id="referenceSample" disabled>Bölgeden öner</button>
          <div id="referenceLatest"></div>
        </div>
      </div>
    </section>
    <section id="referenceReviewStep" class="reference-review" hidden aria-label="Önerileri onayla">
      <div class="reference-step-heading">
        <h4>2. Onaylanacak değerler</h4>
        <button type="button" class="secondary" id="referenceBack">Bölgelere dön</button>
      </div>
      <p class="reference-note">Renkleri ve yaklaşık ölçüleri düzenle. Yalnızca işaretlediğin değerler profile eklenir.</p>
      <div id="referenceSuggestions" class="reference-suggestions"></div>
      <div class="reference-profile-name">
        <label for="referenceProfileName">Profil adı</label>
        <input id="referenceProfileName" type="text" maxlength="40" autocomplete="off" placeholder="Örn. Açık sohbet">
        <p class="reference-note">Profil bu tarayıcıya kaydedilir; mevcut görünüm değişmez. Daha sonra karşılaştırıp uygulayabilirsin.</p>
      </div>
    </section>
    <p id="referenceStatus" role="status" aria-live="polite"></p>`;
  const get = selector => body.querySelector(selector);
  const file = get('#referenceFile'), stage = get('.reference-image-stage'), selection = get('.reference-selection');
  const mark = get('#referenceMark'), review = get('#referenceReviewStep');
  const regionPicker = get('#referenceRegion'), scale = get('#referenceScale'), sampleButton = get('#referenceSample');
  const coords = [get('#referenceX'), get('#referenceY'), get('#referenceWidth'), get('#referenceHeight')];
  const suggestions = new Map(), regions = new Map();
  let image = null, seq = 0, closed = false, drag = null, step = 'upload', decodeController = null;
  let themeDraft = { region: THEME_REGION, value: '', approved: false };
  const feedback = text => { get('#referenceStatus').textContent = text || ''; };
  const getRegion = () => REFERENCE_REGIONS.find(region => region.id === regionPicker.value);
  const regionRect = () => regions.get(regionPicker.value);
  const release = decoded => {
    if (!decoded) return;
    decoded.canvas.remove();
    decoded.canvas.width = decoded.canvas.height = 0;
  };

  const modal = openModal({
    title: 'Ekran görüntüsünden profil',
    bodyNode: body,
    buttons: [
      { label: 'Vazgeç' },
      { label: 'Önerileri gözden geçir', className: 'reference-primary', keepOpen: true, onClick: enterReview },
      { label: 'Profili kaydet', className: 'reference-primary', keepOpen: true, onClick: persist },
    ],
    onClose() {
      closed = true;
      clearImage();
      get('#referenceProfileName').value = '';
    },
  });
  modal.overlay.classList.add('reference-profile-overlay');
  modal.card.classList.add('reference-profile-modal');
  const [, reviewButton, saveButton] = modal.card.querySelectorAll('.app-modal-actions button');
  reviewButton.id = 'referenceReview';
  saveButton.id = 'referenceSave';

  const colorGroup = node('optgroup'); colorGroup.label = 'Renkler';
  const measureGroup = node('optgroup'); measureGroup.label = 'Ölçüler (ölçek gerekebilir)';
  for (const region of REFERENCE_REGIONS) {
    const option = node('option', '', region.label);
    option.value = region.id;
    (region.kind === 'color' ? colorGroup : measureGroup).append(option);
  }
  regionPicker.append(colorGroup, measureGroup);

  function setStep(next) {
    step = next;
    mark.hidden = next !== 'mark';
    review.hidden = next !== 'review';
    reviewButton.hidden = next !== 'mark';
    saveButton.hidden = next !== 'review';
    get('.reference-upload').hidden = next === 'review';
    syncButtons();
  }

  function clearImage() {
    seq++;
    decodeController?.abort();
    decodeController = null;
    release(image);
    image = null;
    // Cancel stale asynchronous decode completions and drop all image-derived
    // metadata; a closed modal never keeps a pixel buffer during its fade.
    drag = null;
    file.value = '';
    get('#referenceDiscard').hidden = true;
    get('#referenceDimensions').textContent = '';
    get('#referenceLatest').replaceChildren();
    get('#referenceSuggestions').replaceChildren();
    regions.clear();
    suggestions.clear();
    themeDraft = { region: THEME_REGION, value: '', approved: false };
    scale.value = '';
    get('#referenceProfileName').value = '';
    selection.hidden = true;
    coords.forEach(input => { input.value = ''; input.removeAttribute('max'); input.removeAttribute('aria-invalid'); });
    stage.classList.remove('is-zoomed');
    get('#referenceZoom').setAttribute('aria-pressed', 'false');
    get('#referenceZoom').textContent = 'Görseli büyüt';
    get('#referenceCount').textContent = '0 öneri';
    feedback('');
    setStep('upload');
  }

  async function loadFile() {
    const selected = file.files?.[0];
    if (!selected) return;
    clearImage();
    const current = seq;
    const controller = new AbortController();
    decodeController = controller;
    feedback('Görsel hazırlanıyor…');
    try {
      const decoded = await decodeReferenceImage(selected, { signal: controller.signal });
      if (closed || current !== seq) {
        release(decoded);
        return;
      }
      image = decoded;
      stage.prepend(decoded.canvas);
      decoded.canvas.setAttribute('aria-hidden', 'true');
      get('#referenceDimensions').textContent = `${image.sourceWidth} × ${image.sourceHeight} piksel`;
      const maxes = [image.sourceWidth - 1, image.sourceHeight - 1, image.sourceWidth, image.sourceHeight];
      coords.forEach((input, i) => { input.max = maxes[i]; });
      get('#referenceDiscard').hidden = false;
      setStep('mark');
      selectRegion();
      feedback('Görsel hazır. Bir alan seçip örnekle.');
      regionPicker.focus({ preventScroll: true });
      modal.card.querySelector('.app-modal-body').scrollTop = 0;
    } catch (error) {
      if (closed || current !== seq) return;
      // Decoder provides only fixed, Turkish messages (never the original
      // filename, file content or a browser diagnostic).
      clearImage();
      feedback(typeof error?.message === 'string' ? error.message : 'Görsel açılamadı. Başka bir dosya dene.');
    } finally {
      if (decodeController === controller) decodeController = null;
    }
  }

  function showRectangle(rect = regionRect()) {
    if (!image || !rect) { selection.hidden = true; return; }
    const { sourceWidth: w, sourceHeight: h } = image;
    Object.assign(selection.style, {
      left: rect.x / w * 100 + '%', top: rect.y / h * 100 + '%',
      width: rect.w / w * 100 + '%', height: rect.h / h * 100 + '%',
    });
    selection.hidden = false;
  }

  function invalidateChangedSuggestion(rect) {
    const entry = suggestions.get(regionPicker.value);
    if (!entry) return false;
    const equal = rect && ['x','y','w','h'].every(key => rect[key] === entry.rect[key]);
    if (equal) return false;
    suggestions.delete(regionPicker.value);
    renderLatest();
    return true;
  }

  function setRect(rect) {
    const invalidated = invalidateChangedSuggestion(rect);
    regions.set(regionPicker.value, rect);
    [rect.x, rect.y, rect.w, rect.h].forEach((n, i) => {
      coords[i].value = String(n);
      coords[i].removeAttribute('aria-invalid');
    });
    showRectangle(rect);
    if (invalidated) feedback('Bölge değişti; yeni bölgeden yeniden örnekle.');
    syncButtons();
  }

  function readCoordinates() {
    if (!image) return null;
    const [x, y, w, h] = coords.map(input => input.value === '' ? NaN : Number(input.value));
    if ([x, y, w, h].some(n => !Number.isInteger(n)) ||
        x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > image.sourceWidth || y + h > image.sourceHeight) return null;
    return { x, y, w, h };
  }

  function editCoordinates() {
    const rect = readCoordinates();
    if (rect) {
      const invalidated = invalidateChangedSuggestion(rect);
      regions.set(regionPicker.value, rect);
      coords.forEach(input => input.removeAttribute('aria-invalid'));
      showRectangle(rect);
      feedback(invalidated ? 'Bölge değişti; yeni bölgeden yeniden örnekle.' : '');
    } else {
      invalidateChangedSuggestion(null);
      regions.delete(regionPicker.value);
      selection.hidden = true;
      coords.forEach(input => input.setAttribute('aria-invalid', 'true'));
      feedback('Koordinatlar görüntünün içinde, pozitif genişlik ve yükseklikte olmalı.');
    }
    syncButtons();
  }

  function point(event) {
    if (!image) return null;
    const bounds = image.canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    const toPixel = (fraction, n) => Math.min(n, Math.max(0, Math.round(fraction * n)));
    return {
      x: toPixel((event.clientX - bounds.left) / bounds.width, image.sourceWidth),
      y: toPixel((event.clientY - bounds.top) / bounds.height, image.sourceHeight),
    };
  }
  function dragRect(a, b) {
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
  }

  stage.addEventListener('pointerdown', event => {
    if (!image || event.button !== 0 || drag) return;
    const start = point(event);
    if (!start) return;
    event.preventDefault();
    drag = { pointerId: event.pointerId, start, region: regionPicker.value, previous: regionRect() };
    stage.setPointerCapture?.(event.pointerId);
  });
  stage.addEventListener('pointermove', event => {
    if (!drag || drag.pointerId !== event.pointerId || drag.region !== regionPicker.value) return;
    const end = point(event);
    if (!end) return;
    showRectangle(dragRect(drag.start, end));
  });
  stage.addEventListener('pointerup', event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const lastDrag = drag;
    drag = null;
    const end = point(event);
    if (!end || lastDrag.region !== regionPicker.value) { showRectangle(); return; }
    const rect = dragRect(lastDrag.start, end);
    if (!rect.w || !rect.h) { showRectangle(); feedback('Bir bölge seçmek için iki köşe arasında sürükle.'); return; }
    feedback('');
    setRect(rect);
  });
  function cancelDrag(event) {
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag = null;
    showRectangle();
  }
  stage.addEventListener('pointercancel', cancelDrag);
  stage.addEventListener('lostpointercapture', cancelDrag);

  function validScale() {
    const value = scale.value.trim();
    return value && Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;
  }

  function selectRegion() {
    const current = getRegion();
    if (!current) return;
    get('#referenceHint').textContent = current.hint;
    if (current.kind === 'measure') get('.reference-scale-box').open = true;
    const rect = regionRect();
    if (rect) setRect(rect);
    else {
      coords.forEach(input => { input.value = ''; input.removeAttribute('aria-invalid'); });
      selection.hidden = true;
    }
    renderLatest();
    syncButtons();
  }

  function renderLatest() {
    const parent = get('#referenceLatest');
    parent.replaceChildren();
    const entry = suggestions.get(regionPicker.value);
    if (!entry) return;
    const label = node('div', 'reference-latest');
    const swatch = node('span', 'reference-swatch');
    if (entry.region.kind === 'color') {
      swatch.style.backgroundColor = normalizeHex(entry.value) || 'transparent';
      label.append(swatch);
    }
    const text = entry.region.kind === 'measure' ? `${entry.value} px (yaklaşık)`
      : `${entry.value.toUpperCase()}${entry.ambiguous ? ' · Belirsiz örnek' : ''}`;
    label.append(node('span', '', text));
    parent.append(label);
  }

  function sample() {
    const region = getRegion(), rect = readCoordinates();
    if (!region || !image || !rect) return;
    if (region.kind === 'color') {
      const { canvas, sourceWidth, sourceHeight } = image;
      const x = Math.min(canvas.width - 1, Math.floor(rect.x / sourceWidth * canvas.width));
      const y = Math.min(canvas.height - 1, Math.floor(rect.y / sourceHeight * canvas.height));
      const w = Math.min(canvas.width - x, Math.ceil((rect.x + rect.w) / sourceWidth * canvas.width) - x);
      const h = Math.min(canvas.height - y, Math.ceil((rect.y + rect.h) / sourceHeight * canvas.height) - y);
      let palette;
      try {
        palette = suggestReferenceColors(canvas.getContext('2d').getImageData(x, y, w, h).data);
      } catch {
        clearImage();
        feedback('Görsel okunamadı; kaynak görüntü kaldırıldı. Yeniden dosya seç.');
        return;
      }
      if (!palette.colors.length) {
        suggestions.delete(region.id);
        feedback('Bu bölgede güvenilir renk bulunamadı. Daha geniş, opak bir alan seç.');
      } else {
        suggestions.set(region.id, { region, rect, value: palette.colors[0], alternatives: palette.colors, ambiguous: palette.ambiguous, approved: false });
        feedback(palette.ambiguous ? 'Renkler karışık; öneriyi kontrol et, gerekirse başka ton seç.' : 'Renk önerisi eklendi.');
      }
    } else {
      const value = estimateReferenceMeasure(region.id, rect.h, validScale());
      if (value === null) {
        suggestions.delete(region.id);
        feedback('Ölçek bilinmiyor veya seçilen bölge desteklenen ölçü aralığı dışında. Bölgeyi ya da oranı kontrol et.');
      } else {
        suggestions.set(region.id, { region, rect, value, approved: false });
        feedback('Yaklaşık ölçü önerildi. Onaylamadan önce kontrol et.');
      }
    }
    renderLatest();
    syncButtons();
  }

  function validateValue(entry, raw) {
    const { region } = entry;
    if (region.kind === 'color') return normalizeHex(raw);
    if (region.kind === 'measure') {
      if (String(raw).trim() === '') return null;
      const number = Number(raw);
      return sanitizeReferencePatch({ [region.id]: number })[region.id] ?? null;
    }
    return ['dark', 'light'].includes(raw) ? raw : null;
  }

  function currentPatch() {
    const approved = {};
    for (const entry of [...suggestions.values(), themeDraft]) {
      const value = validateValue(entry, entry.value);
      if (entry.approved && value !== null) approved[entry.region.id] = value;
    }
    return sanitizeReferencePatch(approved);
  }

  function syncButtons() {
    sampleButton.disabled = !image || !readCoordinates() ||
      (getRegion()?.kind === 'measure' && validScale() === null);
    reviewButton.disabled = !image || !suggestions.size;
    const count = [...suggestions.values(), themeDraft].filter(entry => entry.approved && validateValue(entry, entry.value) !== null).length;
    get('#referenceCount').textContent = suggestions.size + ' öneri';
    saveButton.disabled = step !== 'review' || count === 0;
    saveButton.textContent = count ? `Profili kaydet (${count})` : 'Profili kaydet';
  }

  function proposalRow(entry) {
    const row = node('article', 'reference-proposal');
    row.dataset.suggestion = entry.region.id;
    const checkId = 'referenceApprove-' + entry.region.id;
    const valId = 'referenceValue-' + entry.region.id;
    const approval = node('label', 'reference-approval');
    const checkbox = node('input'); checkbox.type = 'checkbox'; checkbox.id = checkId;
    checkbox.dataset.approve = ''; checkbox.checked = entry.approved;
    approval.append(checkbox, node('span', '', entry.region.label));
    row.append(approval);

    const valueField = node('div', 'reference-value');
    const valueLabel = node('label', 'reference-small-label', entry.region.kind === 'color' ? 'Renk (HEX)' : entry.region.kind === 'measure' ? 'Ölçü (px)' : 'Tema');
    valueLabel.htmlFor = valId;
    let control, swatch, alternatives;
    if (entry.region.kind === 'color') {
      control = node('input'); control.type = 'text'; control.maxLength = 7;
      control.autocomplete = 'off'; control.spellcheck = false;
      control.value = entry.value;
      swatch = node('span', 'reference-swatch');
      valueField.append(valueLabel, swatch, control);
      if (entry.alternatives.length > 1) {
        alternatives = node('select');
        alternatives.dataset.alternative = '';
        alternatives.setAttribute('aria-label', entry.region.label + ' diğer tonlar');
        const placeholder = node('option', '', 'Önerilen tonlar'); placeholder.value = '';
        alternatives.append(placeholder);
        entry.alternatives.forEach(color => {
          const option = node('option', '', color.toUpperCase());
          option.value = color.toLowerCase(); alternatives.append(option);
        });
        alternatives.value = entry.alternatives.includes(normalizeHex(entry.value)) ? normalizeHex(entry.value) : '';
        valueField.append(alternatives);
      }
    } else if (entry.region.kind === 'measure') {
      control = node('input'); control.type = 'number';
      const limit = MEASURES[entry.region.id];
      if (limit) Object.assign(control, limit);
      control.inputMode = 'decimal'; control.value = entry.value;
      valueField.append(valueLabel, control);
    } else {
      control = node('select');
      for (const [value, label] of [['', 'Tema seç'], ['light', 'Açık'], ['dark', 'Koyu']]) {
        const option = node('option', '', label); option.value = value;
        control.append(option);
      }
      control.value = entry.value;
      valueField.append(valueLabel, control);
    }
    control.id = valId; control.dataset.value = '';
    row.append(valueField);
    const hintText = entry.region.kind === 'color'
      ? (entry.ambiguous ? 'Belirsiz · küçük veya karışık örnek; kontrol ederek seç.' : '')
      : entry.region.kind === 'measure' ? 'Yaklaşık · elle düzeltebilirsin.' : 'İsteğe bağlı. Kaynaktan tema tahmini yapılmaz.';
    if (hintText) row.append(node('p', entry.ambiguous ? 'reference-uncertain' : 'reference-note', hintText));
    function syncValidation() {
      const value = validateValue(entry, control.value);
      checkbox.disabled = value === null;
      control.setAttribute('aria-invalid', String(value === null && control.value !== ''));
      if (swatch) swatch.style.backgroundColor = value || 'transparent';
    }
    function valueChanged() {
      entry.value = control.value;
      entry.approved = false;
      checkbox.checked = false;
      if (alternatives) alternatives.value = entry.alternatives.includes(normalizeHex(entry.value)) ? normalizeHex(entry.value) : '';
      syncValidation();
      syncButtons();
    }
    control.addEventListener('input', valueChanged);
    control.addEventListener('change', () => {
      if (entry.value !== control.value) valueChanged();
    });
    checkbox.addEventListener('change', () => {
      entry.approved = checkbox.checked && !checkbox.disabled;
      syncButtons();
    });
    alternatives?.addEventListener('change', () => {
      if (!alternatives.value) return;
      control.value = alternatives.value;
      valueChanged();
    });
    syncValidation();
    return row;
  }

  function enterReview() {
    if (!image || !suggestions.size) return;
    const area = get('#referenceSuggestions');
    area.replaceChildren();
    // Display colors first in the stable region order, measurements next.
    for (const region of REFERENCE_REGIONS) {
      const entry = suggestions.get(region.id);
      if (entry) area.append(proposalRow(entry));
    }
    area.append(proposalRow(themeDraft));
    setStep('review');
    feedback('');
    area.querySelector('[data-approve]')?.focus();
    modal.card.querySelector('.app-modal-body').scrollTop = 0;
  }

  function persist() {
    if (closed || step !== 'review') return;
    const patch = currentPatch();
    if (!Object.keys(patch).length) { feedback('En az bir geçerli değeri onayla.'); return; }
    const name = get('#referenceProfileName').value.trim();
    if (!name || name.length > 40) {
      feedback('Profil için 1–40 karakterlik bir ad gir.');
      get('#referenceProfileName').focus();
      get('#referenceStatus').scrollIntoView?.({ block: 'nearest' });
      return;
    }
    let result;
    try { result = save(name, patch); }
    catch { result = 'Profil kaydedilemedi. Yeniden dene.'; }
    if (result !== true) {
      feedback(typeof result === 'string' ? result : 'Profil kaydedilemedi. Yeniden dene.');
      get('#referenceStatus').scrollIntoView?.({ block: 'nearest' });
      return;
    }
    modal.close('reference-saved');
  }

  file.addEventListener('change', loadFile);
  get('#referenceDiscard').addEventListener('click', () => { clearImage(); feedback('Görsel kaldırıldı.'); file.focus(); });
  get('#referenceZoom').addEventListener('click', event => {
    const zoomed = stage.classList.toggle('is-zoomed');
    event.currentTarget.setAttribute('aria-pressed', String(zoomed));
    event.currentTarget.textContent = zoomed ? 'Görseli sığdır' : 'Görseli büyüt';
  });
  regionPicker.addEventListener('change', () => { drag = null; feedback(''); selectRegion(); });
  coords.forEach(input => input.addEventListener('input', editCoordinates));
  scale.addEventListener('input', () => {
    for (const [id, entry] of suggestions) if (entry.region.kind === 'measure') suggestions.delete(id);
    feedback('Ölçek değişti. Ölçü önerileri için bölgeyi tekrar örnekle.');
    renderLatest();
    syncButtons();
  });
  sampleButton.addEventListener('click', sample);
  get('#referenceBack').addEventListener('click', () => {
    setStep('mark');
    feedback('');
    selectRegion();
    regionPicker.focus();
  });
  setStep('upload');
  file.focus({ preventScroll: true });
  return modal;
}
