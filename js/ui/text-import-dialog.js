/* Plain-text import is staged outside the project. Only a successful, explicit
 * apply passes the resolved scenario and newly approved people to the caller. */
import { openModal } from './modal.js';
import {
  parseTextImport, buildTextImport, NEW_TARGET, UNRESOLVED_TARGET, personTarget,
} from '../features/text-import.js';

const element = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const option = (value, text) => {
  const node = element('option', '', text);
  node.value = value;
  return node;
};
const labelFor = (id, text) => {
  const node = element('label', '', text);
  node.htmlFor = id;
  return node;
};
const own = (values, key, fallback) => Object.hasOwn(values, key) ? values[key] : fallback;

export function openTextImportDialog({ people = {}, selfName = '', activeTitle = '', onApply, onOpenScenario } = {}) {
  const body = element('div', 'text-import-body');
  body.innerHTML = `
    <section id="textImportSourceStep" class="text-import-stack" aria-label="Düz metin gir">
      <p class="text-import-note">Her mesajı <strong>Ad: mesaj</strong> biçiminde ayrı bir satıra yaz veya yapıştır. Kişileri ve tanınmayan satırları aktarım öncesinde gözden geçireceksin.</p>
      <label for="textImportSource">Konuşma metni</label>
      <textarea id="textImportSource" rows="8" spellcheck="false" placeholder="Ayşe: Merhaba!&#10;Ben: Nasılsın?&#10;Ayşe: İyiyim."></textarea>
      <p class="text-import-note">Girintili devam satırlarını önceki mesaja birleştirebilir veya atlayabilirsin. Komutlar bu araçla çalıştırılmaz.</p>
      <div class="text-import-command">
        <div>
          <strong>Komutlu senaryo mu?</strong>
          <p class="text-import-note">Bekleme, yazıyor, tepki ve diğer @ komutları için Senaryo metni alanını kullan.</p>
        </div>
        <button type="button" id="textImportOpenScenario" class="secondary">Senaryo metnini aç</button>
      </div>
      <p id="textImportSourceHint" class="text-import-note" hidden>Yazdığın metni kaybetmemek için önce kopyala veya temizle.</p>
    </section>
    <section id="textImportReviewStep" class="text-import-stack" aria-label="Aktarım önizlemesi" hidden>
      <div class="text-import-heading">
        <h4 tabindex="-1" id="textImportReviewHeading">Aktarım önizlemesi</h4>
        <button type="button" class="secondary" id="textImportBack">Metni düzenle</button>
      </div>
      <p class="text-import-summary" id="textImportSummary" role="status" aria-live="polite"></p>
      <p class="text-import-note">Eşleşmeleri, renkleri ve aktarılacak satırları kontrol et. Onay verene kadar mevcut proje değişmez.</p>
      <div class="text-import-stack text-import-panel">
        <label for="textImportDestination">Aktarılacak yer</label>
        <select id="textImportDestination">
          <option value="append">Mevcut sohbetin sonuna ekle</option>
          <option value="new">Yeni sohbet oluştur</option>
        </select>
        <p id="textImportTargetTitle" class="text-import-note"></p>
        <div class="text-import-stack" id="textImportNewTitle" hidden>
          <label for="textImportTitle">Yeni sohbet adı</label>
          <input id="textImportTitle" type="text" maxlength="80" autocomplete="off" placeholder="Örn. Yolculuk planı">
        </div>
      </div>
      <section class="text-import-stack" id="textImportSpeakersSection" aria-labelledby="textImportSpeakerHeading">
        <h4 id="textImportSpeakerHeading">Kişileri eşleştir</h4>
        <p class="text-import-note">“Ben” seçimi, metindeki konuşmacıyı mevcut kendi kişine eşler; diğer sohbetlerdeki kimliğini değiştirmez.</p>
        <div id="textImportSpeakers" class="text-import-speakers"></div>
      </section>
      <section class="text-import-stack" aria-labelledby="textImportRowsHeading">
        <div class="text-import-heading">
          <h4 id="textImportRowsHeading">Kaynak satırlar</h4>
          <button type="button" class="secondary" id="textImportFilter" aria-pressed="false" hidden>Belirsiz satırlar</button>
        </div>
        <p class="text-import-note">Belirsiz satırlar için karar ver. Devam satırları bir boşlukla önceki mesaja eklenir; komutlar yalnızca atlanabilir.</p>
        <ol id="textImportRows" class="text-import-rows"></ol>
      </section>
      <details class="text-import-panel" id="textImportResult">
        <summary>Oluşacak senaryo metni</summary>
        <pre id="textImportScript"></pre>
      </details>
    </section>
    <p id="textImportStatus" role="status" aria-live="polite"></p>
  `;
  const get = selector => body.querySelector(selector);
  const input = get('#textImportSource');
  const sourceStep = get('#textImportSourceStep'), reviewStep = get('#textImportReviewStep');
  const destination = get('#textImportDestination'), title = get('#textImportTitle');
  const sourceHint = get('#textImportSourceHint'), commandButton = get('#textImportOpenScenario');
  const speakersBox = get('#textImportSpeakers'), rowsBox = get('#textImportRows');
  const summary = get('#textImportSummary'), script = get('#textImportScript');
  const targetTitle = get('#textImportTargetTitle');
  const choices = { targets: {}, names: {}, colors: {}, rowActions: {} };
  const existingNames = [...new Set([...Object.keys(people), ...(selfName ? [selfName] : [])])];
  const isSelf = name => name === selfName;
  let preview = null, current = null, previewText = null, closed = false, busy = false;
  let step = 'source';
  const statusNode = get('#textImportStatus');
  const status = text => { statusNode.textContent = text || ''; };

  const modal = openModal({
    title: 'Düz metinden konuşma',
    bodyNode: body,
    buttons: [
      { label: 'Vazgeç' },
      { label: 'Önizle', className: 'text-import-primary', keepOpen: true, onClick: enterPreview },
      { label: 'Aktar', className: 'text-import-primary', keepOpen: true, onClick: apply },
    ],
    onClose() {
      closed = true;
      input.value = '';
      title.value = '';
      speakersBox.replaceChildren();
      rowsBox.replaceChildren();
      script.textContent = '';
      status('');
      preview = current = previewText = null;
      for (const key of Object.keys(choices)) choices[key] = {};
    },
  });
  modal.overlay.classList.add('text-import-overlay');
  modal.card.classList.add('text-import-modal');
  modal.card.querySelector('.app-modal-actions').before(statusNode);
  const [, previewButton, applyButton] = modal.card.querySelectorAll('.app-modal-actions button');
  previewButton.id = 'textImportPreview';
  applyButton.id = 'textImportApply';

  function switchStep(next) {
    step = next;
    sourceStep.hidden = next !== 'source';
    reviewStep.hidden = next !== 'review';
    previewButton.hidden = next !== 'source';
    applyButton.hidden = next !== 'review';
    status('');
    modal.card.querySelector('.app-modal-body').scrollTop = 0;
    if (next === 'review') {
      refresh();
      get('#textImportReviewHeading').focus({ preventScroll: true });
    } else {
      syncSource();
      (previewButton.disabled ? modal.card : previewButton).focus({ preventScroll: true });
    }
  }

  function syncSource() {
    const hasText = Boolean(input.value.trim());
    previewButton.disabled = !hasText;
    commandButton.hidden = typeof onOpenScenario !== 'function';
    commandButton.disabled = hasText;
    sourceHint.hidden = !hasText || commandButton.hidden;
    status('');
  }

  input.addEventListener('input', syncSource);
  commandButton.addEventListener('click', () => {
    if (closed || input.value.trim() || typeof onOpenScenario !== 'function') return;
    modal.close('scenario');
    onOpenScenario();
  });
  get('#textImportBack').addEventListener('click', () => switchStep('source'));
  destination.addEventListener('change', refresh);
  title.addEventListener('input', refresh);
  get('#textImportFilter').addEventListener('click', event => {
    const pressed = event.currentTarget.getAttribute('aria-pressed') !== 'true';
    event.currentTarget.setAttribute('aria-pressed', String(pressed));
    event.currentTarget.textContent = pressed ? 'Tüm satırlar' : 'Belirsiz satırlar';
    for (const row of rowsBox.children) row.hidden = pressed && row.dataset.kind === 'message';
  });

  function enterPreview() {
    if (closed || step !== 'source') return;
    const value = input.value;
    if (value !== previewText || !preview) {
      const parsed = parseTextImport(value, { people, selfName });
      if (parsed.error) { status(parsed.error); return; }
      if (!parsed.rows?.length) { status('Aktarılabilecek bir satır bulunamadı.'); return; }
      preview = parsed;
      previewText = value;
      for (const key of Object.keys(choices)) choices[key] = {};
      renderSpeakers();
      renderRows();
    }
    switchStep('review');
  }

  function targetFor(speaker) {
    return own(choices.targets, speaker.id, speaker.suggestedTarget || UNRESOLVED_TARGET);
  }
  function selectedName(speaker) {
    if (!speaker) return '';
    const target = targetFor(speaker);
    if (target === NEW_TARGET) return own(choices.names, speaker.id, speaker.name).trim();
    if (target?.startsWith('person:')) return target.slice('person:'.length);
    return speaker.name;
  }

  function renderSpeakers() {
    speakersBox.replaceChildren();
    get('#textImportSpeakersSection').hidden = !preview.speakers.length;
    preview.speakers.forEach((speaker, index) => {
      const card = element('div', 'text-import-speaker text-import-panel');
      card.dataset.importSpeaker = String(speaker.id);
      const head = element('div', 'text-import-speaker-head');
      head.append(element('strong', '', speaker.name));
      const match = element('span', 'text-import-badge');
      match.dataset.speakerBadge = '';
      head.append(match);
      const targetId = 'textImportSpeaker-' + index;
      const select = element('select');
      select.id = targetId;
      select.dataset.target = '';
      select.append(option(UNRESOLVED_TARGET, 'Bir kişi seç…'));
      for (const name of existingNames) {
        select.append(option(personTarget(name), isSelf(name) ? 'Ben (' + name + ')' : name));
      }
      select.append(option(NEW_TARGET, 'Yeni kişi oluştur'));
      select.value = targetFor(speaker);

      const newFields = element('div', 'text-import-new-person');
      newFields.dataset.newFields = '';
      const name = element('input');
      name.type = 'text';
      name.autocomplete = 'off';
      name.id = 'textImportName-' + index;
      name.dataset.name = '';
      name.value = speaker.name;
      const color = element('input');
      color.type = 'color';
      color.id = 'textImportColor-' + index;
      color.dataset.color = '';
      color.value = speaker.color;
      const nameField = element('div', 'text-import-stack');
      nameField.append(labelFor(name.id, 'Yeni kişinin adı'), name);
      const colorField = element('div', 'text-import-stack');
      colorField.append(labelFor(color.id, 'Renk'), color);
      newFields.append(nameField, colorField);
      card.append(head);
      if (speaker.ambiguous) {
        const text = speaker.matches?.length > 1 ? 'Benzer kişiler: ' + speaker.matches.join(', ') : 'Benzer adlar var; kişiyi elle seç.';
        card.append(element('p', 'text-import-note', text));
      }
      card.append(labelFor(targetId, 'Eşleştir'), select, newFields);
      select.addEventListener('change', () => {
        choices.targets[speaker.id] = select.value;
        refresh();
      });
      name.addEventListener('input', () => {
        choices.names[speaker.id] = name.value;
        refresh();
      });
      color.addEventListener('input', () => {
        choices.colors[speaker.id] = color.value;
        refresh();
      });
      speakersBox.append(card);
    });
  }

  function renderRows() {
    rowsBox.replaceChildren();
    const filter = get('#textImportFilter');
    filter.hidden = !preview.rows.some(row => row.kind !== 'message');
    filter.setAttribute('aria-pressed', 'false');
    filter.textContent = 'Belirsiz satırlar';
    preview.rows.forEach((row, index) => {
      const card = element('li', 'text-import-row');
      card.dataset.importRow = String(row.id);
      card.dataset.kind = row.kind;
      const number = element('span', 'text-import-line-number', String(row.lineNumber));
      number.setAttribute('aria-label', row.lineNumber + '. satır');
      const detail = element('div', 'text-import-row-detail');
      const header = element('strong', 'text-import-row-label');
      header.dataset.rowLabel = '';
      detail.append(header, element('p', 'text-import-message', row.text));
      if (row.kind !== 'message') {
        const picker = element('select');
        picker.id = 'textImportRow-' + index;
        picker.dataset.rowAction = '';
        picker.append(option('', 'Karar ver…'), option('skip', 'Bu satırı atla'));
        if (row.kind !== 'command' && row.attachable !== false) {
          picker.append(option('attach', 'Önceki mesaja ekle'));
        }
        const hint = labelFor(picker.id, row.lineNumber + '. satır için karar');
        hint.className = 'sr-only';
        detail.append(hint, picker);
        if (row.reason) detail.append(element('p', 'text-import-note', row.reason));
        picker.addEventListener('change', () => {
          choices.rowActions[row.id] = picker.value;
          refresh();
        });
      }
      card.append(number, detail);
      rowsBox.append(card);
    });
  }

  function updateMappings() {
    const names = new Map(preview.speakers.map(speaker => [speaker.id, speaker]));
    Array.from(speakersBox.children).forEach((card, i) => {
      const speaker = preview.speakers[i], target = targetFor(speaker);
      card.querySelector('[data-new-fields]').hidden = target !== NEW_TARGET;
      const badge = card.querySelector('[data-speaker-badge]');
      badge.textContent = !target ? 'Eşleşme gerekli' : target === NEW_TARGET ? 'Yeni kişi'
        : isSelf(selectedName(speaker)) ? 'Ben' : 'Mevcut kişi';
      card.classList.toggle('is-uncertain', !target);
    });
    Array.from(rowsBox.children).forEach((card, i) => {
      const row = preview.rows[i];
      const name = selectedName(names.get(row.speakerId));
      const label = card.querySelector('[data-row-label]');
      if (row.kind === 'message') {
        label.textContent = isSelf(name) ? 'Ben · ' + name : name || 'Gönderen';
      } else {
        label.textContent = { continuation: 'Devam satırı', unknown: 'Belirsiz satır', command: 'Senaryo komutu' }[row.kind] || 'Belirsiz satır';
      }
      const action = own(choices.rowActions, row.id, '');
      card.classList.toggle('is-skipped', action === 'skip');
      card.classList.toggle('is-uncertain', row.kind !== 'message' && !action);
    });
  }

  function refresh() {
    if (closed || !preview || step !== 'review') return;
    const creating = destination.value === 'new';
    get('#textImportNewTitle').hidden = !creating;
    targetTitle.hidden = creating;
    targetTitle.textContent = (activeTitle ? 'Hedef: ' + activeTitle : 'Hedef: Etkin sohbet') + '. Mesajlar senaryonun sonuna eklenir. Mevcut canlı geçmiş korunur; yeni akışı görmek için oynat.';
    updateMappings();
    current = buildTextImport(preview, { ...choices, people, selfName });
    const errors = [...(current.errors || [])];
    if (creating && !title.value.trim()) errors.push('Yeni sohbet için bir ad gir.');
    if (creating && title.value.trim().length > 80) errors.push('Sohbet adı en fazla 80 karakter olabilir.');
    const pending = preview.rows.filter(row => row.kind !== 'message' && !choices.rowActions[row.id]).length
      + preview.speakers.filter(speaker => !targetFor(speaker)).length;
    const counts = [
      current.messageCount + ' mesaj',
      preview.speakers.filter(speaker => targetFor(speaker) === NEW_TARGET).length + (current.errors?.length ? ' yeni kişi önerisi' : ' yeni kişi'),
      current.skippedCount + ' atlanan satır',
    ];
    if (pending) counts.push(pending + ' karar bekliyor');
    summary.textContent = counts.join(' · ');
    script.textContent = current.script || 'Eşleşmeleri ve satır kararlarını tamamla.';
    applyButton.disabled = busy || errors.length > 0 || !current.messageCount;
    status(errors.length ? errors.join(' ') : '');
  }

  async function apply() {
    if (closed || step !== 'review' || busy) return;
    refresh();
    if (applyButton.disabled || typeof onApply !== 'function') return;
    busy = true;
    applyButton.disabled = true;
    try {
      const result = await onApply({
        script: current.script,
        newPeople: current.newPeople,
        messageCount: current.messageCount,
        skippedCount: current.skippedCount,
        destination: destination.value,
        title: destination.value === 'new' ? title.value.trim() : '',
      });
      if (result !== true) throw new Error('Aktarım tamamlanamadı. Tekrar dene.');
      modal.close('applied');
    } catch (error) {
      if (closed) return;
      busy = false;
      refresh();
      status(error?.message || 'Aktarım tamamlanamadı.');
    }
  }

  switchStep('source');
  return modal;
}
