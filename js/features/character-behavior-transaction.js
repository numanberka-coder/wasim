import { state } from '../state.js';
import { runUndoable } from './history.js';
import { interactive } from './interactive-engine.js';
import { isPlayerPlaying } from './player.js';
import { EventType } from './script-parser.js';
import { createSceneTimeline } from './timeline.js';
import { generateCharacterTimings } from './character-behaviors.js';
import { isBehaviorPersonName, isValidCharacterBehavior, normalizeCharacterBehaviors } from './character-behavior-schema.js';

const pending = new WeakMap();

function snapshot() {
  const activeId = state.get('conversations.activeId');
  const activeTitle = state.get('conversations.items').find(item => item.id === activeId)?.title || '';
  const scenario = state.getScenario();
  const behavior = state.getCharacterBehaviors();
  const options = {
    selfName: state.get('selfName'),
    speed: state.get('player.speed'),
    jitter: state.get('player.jitter'),
    messageTimes: { ...state.get('messageTimes') },
  };
  const signature = JSON.stringify({ activeId, scenario, behavior, options });
  const baseline = createSceneTimeline({ scenario, ...options });
  const people = [...new Set([
    ...baseline.entries.filter(entry => entry.event.type === EventType.MESSAGE && entry.canEditDuration)
      .map(entry => entry.event.who),
    ...Object.keys(behavior.profiles),
  ].filter(isBehaviorPersonName))];
  return { activeId, activeTitle, scenario, behavior, options, signature, baseline, people };
}

export function getCharacterBehaviorContext() {
  const { activeTitle, people, behavior, options, signature } = snapshot();
  return { activeTitle, people, behavior, selfName: options.selfName, signature };
}

function requireStopped() {
  if (isPlayerPlaying() || interactive.enabled) {
    throw new Error('Karakter davranışlarını değiştirmek için önce oynatmayı duraklatın ve interaktif modu kapatın.');
  }
}

export function prepareCharacterBehaviorPreview(profiles, expectedSignature) {
  requireStopped();
  const scene = snapshot();
  if (expectedSignature !== undefined && scene.signature !== expectedSignature) {
    throw new Error('Sohbet değişti. Karakter davranışlarını kapatıp tekrar açın.');
  }
  if (!profiles || typeof profiles !== 'object' || Array.isArray(profiles)
      || Object.entries(profiles).some(([name, profile]) => !scene.people.includes(name) || !isValidCharacterBehavior(profile))) {
    throw new Error('Karakter davranışlarını kontrol edin.');
  }
  const revision = Object.keys(profiles).length
    ? (scene.behavior.revision === Number.MAX_SAFE_INTEGER ? 1 : scene.behavior.revision + 1)
    : 0;
  const behavior = normalizeCharacterBehaviors({ profiles, revision });
  const { timings, generatedCount, pausedCount } = generateCharacterTimings({
    scenario: scene.scenario, ...behavior, selfName: scene.options.selfName,
  });
  const preview = {
    baseline: scene.baseline,
    proposed: createSceneTimeline({ scenario: { ...scene.scenario, timings }, ...scene.options }),
    generatedCount, pausedCount,
  };
  // Only a previously prepared plan can be applied. Presentation code receives
  // a projection, not references to the persisted settings or timing map.
  pending.set(preview, { signature: scene.signature, behavior, timings });
  return preview;
}

function captureGeneratedLayer() {
  const scenario = state.getScenario();
  return {
    behavior: state.getCharacterBehaviors(),
    generated: Object.fromEntries(Object.entries(scenario.timings)
      .filter(([, timing]) => timing.generated)
      .map(([id, timing]) => [id, timing.generated])),
  };
}

function writeLayer({ behavior, generated }) {
  const scenario = state.getScenario();
  const timings = scenario.timings;
  for (const id of scenario.ids) {
    const manual = Object.hasOwn(timings, id) ? { ...timings[id] } : {};
    delete manual.generated;
    if (Object.hasOwn(generated, id)) manual.generated = generated[id];
    if (Object.keys(manual).length) Object.defineProperty(timings, id, {
      value: manual, enumerable: true, configurable: true, writable: true,
    });
    else delete timings[id];
  }
  state.setCharacterBehaviors(behavior, true);
  state.setScenario(scenario.text, scenario.ids, false, scenario.times, { timingOnly: true }, timings);
}

export function applyCharacterBehaviorPreview(preview) {
  requireStopped();
  const plan = pending.get(preview);
  const scene = snapshot();
  if (!plan || plan.signature !== scene.signature) {
    throw new Error('Bu önizleme artık güncel değil. Tekrar önizleyin.');
  }
  pending.delete(preview);
  const layer = {
    behavior: plan.behavior,
    generated: Object.fromEntries(Object.entries(plan.timings)
      .filter(([, timing]) => timing.generated)
      .map(([id, timing]) => [id, timing.generated])),
  };
  if (JSON.stringify(captureGeneratedLayer()) === JSON.stringify(layer)) return true;
  runUndoable({
    message: 'Karakter ritmi güncellendi', silent: true,
    capture: captureGeneratedLayer,
    restore: saved => {
      if (state.get('conversations.activeId') === scene.activeId) writeLayer(saved);
    },
    action: () => writeLayer(layer),
  });
  return true;
}
