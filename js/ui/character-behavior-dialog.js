/* Profiles are drafts until the user reviews a complete timeline and applies.
 * Keep the exact speaker keys and never modify the scenario from this dialog. */
import { openModal } from './modal.js';
import {
  DEFAULT_CHARACTER_BEHAVIOR, CHARACTER_BEHAVIOR_LIMITS, isValidCharacterBehavior,
} from '../features/character-behavior-schema.js';

const node = (tag, className = '', text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
};

const timeFormat = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });
const seconds = ms => timeFormat.format(ms / 1000) + ' sn';

const FIELDS = [
  ['readDelayMs', 'Okuma gecikmesi', 'ms'],
  ['typingCps', 'Yazma hızı', 'karakter/sn'],
  ['replyMinMs', 'Yanıt aralığı · en az', 'ms'],
  ['replyMaxMs', 'Yanıt aralığı · en çok', 'ms'],
  ['pauseChance', 'Yazarken duraklama olasılığı', '%'],
  ['pauseMs', 'Duraklama süresi', 'ms'],
];

const PAUSE_FIELDS = new Set(['pauseChance', 'pauseMs']);
const pauseOffset = entry => entry?.typingPause ? entry.typingPause.startMs - entry.startMs : null;
const pauseSpan = entry => entry?.typingPause ? entry.typingPause.endMs - entry.typingPause.startMs : null;
const pauseLabel = entry => entry?.typingPause
  ? seconds(pauseOffset(entry)) + ' – ' + seconds(pauseOffset(entry) + pauseSpan(entry)) : 'Yok';
const entryKey = entry => entry.event.scriptLineId || String(entry.index);
const changed = (before, after) => (
  before.gapBeforeMs !== after.gapBeforeMs || before.durationMs !== after.durationMs
  || before.startMs !== after.startMs || before.endMs !== after.endMs
  || pauseOffset(before) !== pauseOffset(after) || pauseSpan(before) !== pauseSpan(after)
  || before.generatedStart !== after.generatedStart || before.generatedDuration !== after.generatedDuration
);

export function openCharacterBehaviorDialog({
  people = [], selfName = '', activeTitle = '', behavior = {}, onPreview, onApply,
} = {}) {
  const saved = behavior.profiles || {};
  const speakers = [...new Set(people)];
  const names = [...new Set([...speakers, ...Object.keys(saved)])];
  const draft = new Map(names.map(name => [name, {
    enabled: Object.hasOwn(saved, name),
    values: { ...DEFAULT_CHARACTER_BEHAVIOR, ...(Object.hasOwn(saved, name) ? saved[name] : {}) },
  }]));
  const isSelf = name => !!selfName && name.toLowerCase() === selfName.toLowerCase();
  const body = node('div', 'character-behavior-body');
  body.innerHTML = `
    <section id="characterBehaviorEditStep" class="character-behavior-stack" aria-label="Kişi profillerini düzenle">
      <div class="character-behavior-context">
        <span class="character-behavior-note">Etkin sohbet · Normal senaryo</span>
        <strong id="characterBehaviorTitle"></strong>
        <p class="character-behavior-note">Her kişi için okuma, yanıt verme ve yazma alışkanlıklarını belirle. Yeni mesaj satırları için zamanlamayı yeniden üretmen gerekir. Canlı ve etkileşimli modlar değişmez.</p>
      </div>
      <p class="character-behavior-note">Profili kapatılan kişiler varsayılan otomatik zamanlamaya döner. El ile ayarlanan değerler ve senaryo komutları her zaman korunur.</p>
      <div class="character-behavior-heading">
        <h4 tabindex="-1" id="characterBehaviorEditHeading">Kişiler</h4>
        <span id="characterBehaviorEnabledCount" class="character-behavior-note" aria-live="polite"></span>
      </div>
      <div id="characterBehaviorSearchPanel" hidden>
        <label for="characterBehaviorSearch" class="character-behavior-note">Kişi ara</label>
        <input id="characterBehaviorSearch" type="search" placeholder="Kişi adı" autocomplete="off">
      </div>
      <div id="characterBehaviorPeople" class="character-behavior-people"></div>
      <p id="characterBehaviorNoPeople" class="character-behavior-note" hidden>Bu senaryoda ayarlanabilecek kişi yok.</p>
      <p id="characterBehaviorNoMatches" class="character-behavior-note" hidden>Eşleşen kişi bulunamadı.</p>
    </section>
    <section id="characterBehaviorReviewStep" class="character-behavior-stack" aria-label="Zamanlama önizlemesi" hidden>
      <div class="character-behavior-heading">
        <h4 tabindex="-1" id="characterBehaviorReviewHeading">Zamanlama önizlemesi</h4>
        <button type="button" class="secondary" id="characterBehaviorBack">Profilleri düzenle</button>
      </div>
      <div id="characterBehaviorSummary" class="character-behavior-context" role="status" aria-live="polite"></div>
      <p class="character-behavior-note">Önceki ve yeni zamanları karşılaştır. Duraklama aralığı, yazma süresinin başlangıcına göredir. Uygulama yalnızca bu sohbetin zamanlamasını kaydeder.</p>
      <div class="character-behavior-heading">
        <h4>Senaryo akışı</h4>
        <button type="button" class="secondary" id="characterBehaviorFilter" aria-pressed="false">Sadece değişenler</button>
      </div>
      <ol id="characterBehaviorRows" class="character-behavior-rows"></ol>
      <p id="characterBehaviorNoChanges" class="character-behavior-note" hidden>Gösterilecek zamanlama değişikliği yok.</p>
    </section>
    <p id="characterBehaviorStatus" role="status" aria-live="polite"></p>
  `;
  const get = selector => body.querySelector(selector);
  const editStep = get('#characterBehaviorEditStep');
  const reviewStep = get('#characterBehaviorReviewStep');
  const statusNode = get('#characterBehaviorStatus');
  const count = get('#characterBehaviorEnabledCount');
  const search = get('#characterBehaviorSearch');
  const rowsBox = get('#characterBehaviorRows');
  const summaryBox = get('#characterBehaviorSummary');
  const filter = get('#characterBehaviorFilter');
  let preview = null, closed = false, busy = false;

  get('#characterBehaviorTitle').textContent = activeTitle || 'Adsız sohbet';
  get('#characterBehaviorSearchPanel').hidden = names.length < 6;
  get('#characterBehaviorNoPeople').hidden = names.length !== 0;
  const status = text => { statusNode.textContent = text || ''; };

  const modal = openModal({
    title: 'Karakter davranışları',
    bodyNode: body,
    buttons: [
      { label: 'Vazgeç' },
      {
        label: behavior.revision > 0 ? 'Yeniden üret ve önizle' : 'Zamanlamayı önizle',
        className: 'character-behavior-primary', keepOpen: true, onClick: enterPreview,
      },
      { label: 'Uygula', className: 'character-behavior-primary', keepOpen: true, onClick: apply },
    ],
    onClose() { closed = true; preview = null; draft.clear(); },
  });
  modal.overlay.classList.add('character-behavior-overlay');
  modal.card.classList.add('character-behavior-modal');
  const footer = modal.card.querySelector('.app-modal-actions');
  footer.before(statusNode);
  const [, previewButton, applyButton] = footer.querySelectorAll('button');
  previewButton.id = 'characterBehaviorPreview';
  applyButton.id = 'characterBehaviorApply';
  applyButton.hidden = true;
  applyButton.disabled = true;

  function validationProblem() {
    for (const [name, profile] of draft) {
      if (!profile.enabled || isValidCharacterBehavior(profile.values)) continue;
      for (const [key, label, unit] of FIELDS) {
        const { min, max } = CHARACTER_BEHAVIOR_LIMITS[key];
        const value = profile.values[key];
        if (!Number.isSafeInteger(value) || value < min || value > max) {
          return `${name}: ${label} için ${min}–${max} ${unit} arasında tam sayı gir.`;
        }
      }
      if (profile.values.replyMinMs > profile.values.replyMaxMs) {
        return `${name}: Yanıt aralığının alt sınırı üst sınırından büyük olamaz.`;
      }
      return `${name}: Geçerli sayısal değerler gir.`;
    }
    return '';
  }

  function syncDraft() {
    count.textContent = `${[...draft.values()].filter(item => item.enabled).length} etkin / ${names.length} kişi`;
    const problem = validationProblem();
    previewButton.disabled = !!problem || typeof onPreview !== 'function';
    status(problem);
  }

  function renderProfiles() {
    names.forEach((name, index) => {
      const profile = draft.get(name);
      const card = node('section', 'character-behavior-person');
      card.dataset.behaviorPerson = name;
      const label = node('label', 'character-behavior-person-label');
      const toggle = node('input');
      toggle.type = 'checkbox';
      toggle.dataset.behaviorEnabled = '';
      toggle.checked = profile.enabled;
      const who = node('span', 'character-behavior-person-name', isSelf(name) ? `${name} (Ben)` : name);
      label.append(toggle, who);
      card.append(label);
      if (!speakers.includes(name)) card.append(node('p', 'character-behavior-note', 'Bu kişi artık senaryoda konuşmuyor.'));
      const fields = node('div', 'character-behavior-fields');
      fields.hidden = !profile.enabled;
      card.append(fields);
      if (isSelf(name)) fields.append(node('p', 'character-behavior-note character-behavior-self', 'Kendi yazıyor göstergen görüntülenmez. Yazma süresi, mesajın gönderilme süresine yansır.'));
      for (const [key, title, unit] of FIELDS) {
        // Self profiles keep their complete schema, even though pause fields
        // are irrelevant for the user's own invisible typing indicator.
        if (isSelf(name) && PAUSE_FIELDS.has(key)) continue;
        const fieldLabel = node('label', 'character-behavior-field');
        const input = node('input');
        input.id = `${modal.surfaceId}-person-${index}-${key}`;
        fieldLabel.htmlFor = input.id;
        fieldLabel.append(node('span', '', title + ' (' + unit + ')'));
        input.type = 'number';
        input.inputMode = 'numeric';
        input.dataset.behaviorField = key;
        const { min, max } = CHARACTER_BEHAVIOR_LIMITS[key];
        input.min = min;
        input.max = max;
        input.step = '1';
        input.value = profile.values[key];
        fieldLabel.append(input);
        fields.append(fieldLabel);
        input.addEventListener('input', () => {
          profile.values[key] = input.valueAsNumber;
          input.setAttribute('aria-invalid', String(!input.validity.valid || !Number.isFinite(input.valueAsNumber)));
          syncDraft();
        });
      }
      toggle.addEventListener('change', () => {
        profile.enabled = toggle.checked;
        fields.hidden = !profile.enabled;
        syncDraft();
      });
      get('#characterBehaviorPeople').append(card);
    });
  }

  search.addEventListener('input', () => {
    const query = search.value.trim().toLocaleLowerCase('tr');
    let matches = 0;
    body.querySelectorAll('[data-behavior-person]').forEach(card => {
      card.hidden = !card.dataset.behaviorPerson.toLocaleLowerCase('tr').includes(query);
      if (!card.hidden) matches++;
    });
    get('#characterBehaviorNoMatches').hidden = matches > 0 || !names.length;
  });

  function appendComparison(parent, label, before, after, locked = false) {
    const line = node('div', 'character-behavior-compare');
    line.append(node('span', 'character-behavior-compare-label', label + (locked ? ' · Elle' : '')));
    const values = node('div', 'character-behavior-values');
    values.append(node('span', 'character-behavior-before', before), node('span', 'character-behavior-arrow', '→'), node('strong', '', after));
    if (before !== after) values.classList.add('is-changed');
    line.append(values);
    parent.append(line);
  }

  function renderReview() {
    const { baseline, proposed, generatedCount, pausedCount } = preview;
    summaryBox.replaceChildren();
    appendComparison(summaryBox, 'Toplam süre', seconds(baseline.durationMs), seconds(proposed.durationMs));
    summaryBox.append(node('p', 'character-behavior-note', `${generatedCount ?? 0} mesaj için zamanlama üretildi · ${pausedCount ?? 0} yazma duraklaması`));
    rowsBox.replaceChildren();
    const prior = new Map(baseline.entries.map(entry => [entryKey(entry), entry]));
    for (const entry of proposed.entries) {
      const before = prior.get(entryKey(entry));
      if (!before) continue;
      const row = node('li', 'character-behavior-row');
      row.dataset.behaviorLine = entryKey(entry);
      row.dataset.behaviorChanged = String(changed(before, entry));
      const event = entry.event;
      const message = event.type === 'msg';
      const header = node('div', 'character-behavior-row-heading');
      const label = message ? (isSelf(event.who || '') ? `${event.who} (Ben)` : event.who || 'Mesaj') : '@' + event.type;
      header.append(node('strong', '', label));
      if (entry.manualStart || entry.manualDuration) header.append(node('span', 'character-behavior-lock', 'Elle ayarlanmış'));
      row.append(header);
      if (message && (event.text || event.kind)) row.append(node('p', 'character-behavior-message', event.text || `[${event.kind}]`));
      appendComparison(row, 'Önceki bekleme', seconds(before.gapBeforeMs), seconds(entry.gapBeforeMs), entry.manualStart);
      appendComparison(row, message && isSelf(event.who || '') ? 'Gönderim süresi' : 'Süre', seconds(before.durationMs), seconds(entry.durationMs), entry.manualDuration);
      appendComparison(row, 'Başlangıç – bitiş', seconds(before.startMs) + ' – ' + seconds(before.endMs), seconds(entry.startMs) + ' – ' + seconds(entry.endMs));
      if (entry.typingPause || before.typingPause) {
        appendComparison(row, 'Yazma duraklaması', pauseLabel(before), pauseLabel(entry));
      }
      rowsBox.append(row);
    }
    filter.setAttribute('aria-pressed', 'false');
    syncFilter();
  }

  function syncFilter() {
    const onlyChanged = filter.getAttribute('aria-pressed') === 'true';
    let visible = 0;
    rowsBox.querySelectorAll('[data-behavior-line]').forEach(row => {
      row.hidden = onlyChanged && row.dataset.behaviorChanged !== 'true';
      if (!row.hidden) visible++;
    });
    get('#characterBehaviorNoChanges').hidden = visible > 0;
    filter.textContent = onlyChanged ? 'Tüm satırlar' : 'Sadece değişenler';
    filter.hidden = !rowsBox.children.length;
  }

  filter.addEventListener('click', () => {
    filter.setAttribute('aria-pressed', String(filter.getAttribute('aria-pressed') !== 'true'));
    syncFilter();
  });

  function switchStep(reviewing) {
    editStep.hidden = reviewing;
    reviewStep.hidden = !reviewing;
    previewButton.hidden = reviewing;
    applyButton.hidden = !reviewing;
    applyButton.disabled = !reviewing || !preview || typeof onApply !== 'function';
    modal.card.querySelector('.app-modal-body').scrollTop = 0;
    status('');
    get(reviewing ? '#characterBehaviorReviewHeading' : '#characterBehaviorEditHeading').focus({ preventScroll: true });
  }

  get('#characterBehaviorBack').addEventListener('click', () => {
    preview = null;
    switchStep(false);
    rowsBox.replaceChildren();
    syncDraft();
  });

  function enterPreview() {
    if (closed || busy || editStep.hidden || previewButton.disabled) return;
    const problem = validationProblem();
    if (problem) { status(problem); return; }
    try {
      const profiles = Object.fromEntries([...draft].filter(([, value]) => value.enabled)
        .map(([name, value]) => [name, { ...value.values }]));
      preview = onPreview(profiles);
      if (!preview?.baseline || !preview?.proposed) throw new Error('Zamanlama önizlemesi hazırlanamadı.');
      renderReview();
      switchStep(true);
    } catch (error) {
      preview = null;
      status(error?.message || 'Zamanlama önizlemesi hazırlanamadı.');
    }
  }

  function apply() {
    if (closed || busy || reviewStep.hidden || !preview || applyButton.disabled) return;
    busy = true;
    applyButton.disabled = true;
    status('');
    try {
      if (onApply(preview) !== true) throw new Error('Zamanlama uygulanamadı. Yeniden önizle veya tekrar dene.');
      modal.close('apply');
    } catch (error) {
      status(error?.message || 'Zamanlama uygulanamadı.');
    } finally {
      busy = false;
      applyButton.disabled = closed;
    }
  }

  renderProfiles();
  syncDraft();
  return modal;
}
