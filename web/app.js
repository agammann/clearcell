'use strict';

const byId = (id) => document.getElementById(id);
const STEP_MS = 25;
const SAMPLE_MS = 50;
const HOLD_MS = 500;
const STOPPED = 0;
const RUNNING = 1;
const TRIPPED = 2;
const HEALTHY = 0;
const WAITING = 1;
const WATCHDOG = 2;
const GUARD = 3;
const JAM = 4;
const START = 1;
const STOP = 2;
const RESET = 3;
const ACCEPTED = 1;

const inputs = {
  heartbeat: byId('fault-heartbeat'),
  guard: byId('fault-guard'),
  jam: byId('fault-jam'),
};
const commands = {
  [START]: byId('command-start'),
  [STOP]: byId('command-stop'),
  [RESET]: byId('command-reset'),
};
const faults = { heartbeat: false, guard: false, jam: false };
const reasonLabels = {
  [WAITING]: 'Waiting for a sensor sample',
  [WATCHDOG]: 'Heartbeat watchdog',
  [GUARD]: 'Guard open',
  [JAM]: 'Parcel jam',
};

let engine;
let timeMs = 0;
let sequence = 0;
let observations;
let parcels = [];
let sorted = 0;
let feedTime = 0;
let nextParcelId = 4;
let demoIndex = null;
const events = [];

function modelTime() {
  return '+' + (timeMs / 1000).toFixed(3).padStart(6, '0') + ' s';
}

function setText(id, text) {
  const target = byId(id);
  if (target.textContent !== text) target.textContent = text;
}

function metric(id, text, tone) {
  setText(id, text);
  const node = byId(id);
  if (node.dataset.tone !== tone) node.dataset.tone = tone;
}

function addEvent(event, detail, tone = '', id) {
  events.unshift({ time: modelTime(), event, detail, tone, id });
  if (events.length > 60) events.length = 60;
  const rows = events.map((entry) => {
    const row = document.createElement('tr');
    if (entry.id) row.id = entry.id;
    if (entry.tone) row.dataset.tone = entry.tone;
    for (const label of [entry.time, entry.event, entry.detail]) {
      const cell = document.createElement('td');
      cell.textContent = label;
      row.append(cell);
    }
    return row;
  });
  byId('event-rows').replaceChildren(...rows);
  const reset = byId('demo-reset');
  const link = byId('review-demo');
  link.hidden = !reset || !byId('demo-restart') || !byId('demo-complete');
  if (!link.hidden) {
    reset.tabIndex = -1;
    reset.setAttribute('aria-describedby', 'demo-restart');
  }
  if (tone) setText('announcement', event + '. ' + detail);
}

function snapshot() {
  return {
    state: engine.cc_state(),
    health: engine.cc_health(),
    trip: engine.cc_trip_reason(),
    command: engine.cc_command_result(),
    canStart: Boolean(engine.cc_can_start()),
    canReset: Boolean(engine.cc_can_reset()),
    motorEnabled: Boolean(engine.cc_motor_enabled()),
    age: engine.cc_age_ms() >>> 0,
    healthyMs: engine.cc_healthy_ms() >>> 0,
  };
}

function sensorFlags() {
  return (faults.guard ? 0 : 1) | (faults.jam ? 0 : 2);
}

function recordEngineEvents(previous, current, command) {
  if (current.state === TRIPPED && previous?.state !== TRIPPED) {
    const reason = reasonLabels[current.trip] ?? 'Interlock fault';
    const detail = current.trip === WATCHDOG
      ? 'The sensor missed its 150 ms deadline. The conveyor stopped.'
      : reason + ' tripped the interlock. The conveyor stopped.';
    addEvent('Interlock tripped', detail, 'fault');
  }
  if (previous?.health !== HEALTHY && current.health === HEALTHY) {
    addEvent('Sensor input restored', current.state === TRIPPED
      ? 'The latch stays set while healthy samples accumulate.'
      : 'The controller is receiving healthy samples.', 'good');
  }
  if (current.canReset && !previous?.canReset) {
    addEvent('Reset available', 'Received 500 ms of healthy samples. Reset is required.', 'good');
  }
  if (current.canStart && !previous?.canStart && !command) {
    addEvent('Cell ready', 'The conveyor is stopped. Start is available.', 'good');
  }
  if (!command) return;
  if (current.command === ACCEPTED) {
    const demo = demoIndex !== null;
    if (command === RESET) addEvent('Latch reset', 'Reset accepted. The conveyor is still stopped.', 'good',
      demo ? 'demo-reset' : undefined);
    if (command === START) addEvent('Conveyor enabled', 'Start accepted. Parcels can move.', 'good',
      demo && byId('demo-reset') ? 'demo-restart' : undefined);
    if (command === STOP) addEvent('Conveyor stopped', 'Stop accepted. Parcel positions are held.', 'neutral');
    return;
  }
  if (command === START) {
    const message = current.state === TRIPPED ? 'Reset the latched interlock before starting.'
      : current.state === RUNNING ? 'The conveyor is already enabled.'
      : 'The input stream must be healthy for 500 ms before starting.';
    addEvent('Start rejected', message, 'warn');
  }
  if (command === RESET) addEvent('Reset rejected', 'The latched cell needs 500 ms of healthy samples.', 'warn');
}

function updateEngine(command = 0, sendSample = false) {
  if (sendSample && !faults.heartbeat) sequence++;
  const sampleId = sendSample && !faults.heartbeat ? sequence : 0;
  engine.cc_update(timeMs, sampleId, sensorFlags(), command);
  const current = snapshot();
  recordEngineEvents(observations, current, command);
  observations = current;
}

function setFault(name, enabled) {
  faults[name] = enabled;
  inputs[name].checked = enabled;
  const copy = {
    heartbeat: ['Sensor heartbeat stopped.', 'Sensor heartbeat transmission restored.'],
    guard: ['The guard gate was opened.', 'The guard gate was closed.'],
    jam: ['The parcel sensor reports a jam.', 'The parcel jam has been cleared.'],
  };
  addEvent(enabled ? 'Fault injected' : 'Fault cleared', copy[name][enabled ? 0 : 1], enabled ? 'warn' : '');
  updateEngine(0, true);
}

const walkthrough = [
  { at: 625, run: () => updateEngine(START) },
  { at: 2600, run: () => setFault('heartbeat', true) },
  { at: 3300, run: () => updateEngine(START) },
  { at: 4225, run: () => setFault('heartbeat', false) },
  { at: 4325, run: () => updateEngine(RESET) },
  { at: 5000, run: () => updateEngine(RESET) },
  { at: 5525, run: () => updateEngine(START) },
  { at: 7400, run: () => {
    updateEngine(STOP);
    addEvent('Demo complete', 'The trip, held latch, reset, and explicit restart are recorded below.', 'good', 'demo-complete');
  } },
];

function advanceParcels() {
  if (!observations.motorEnabled) return;
  for (const parcel of parcels) parcel.progress += STEP_MS / 4200;
  for (const parcel of parcels.filter(({ progress }) => progress >= 1)) {
    sorted++;
    addEvent('Parcel sorted', 'Parcel ' + String(parcel.id).padStart(2, '0') +
      (parcel.divert ? ' reached the branch outfeed.' : ' reached the straight outfeed.'));
  }
  parcels = parcels.filter(({ progress }) => progress < 1);
  feedTime += STEP_MS;
  if (feedTime >= 1150 && parcels.every(({ progress }) => progress >= .16)) {
    feedTime = 0;
    parcels.push({ id: nextParcelId, progress: 0, divert: nextParcelId % 3 === 2 });
    nextParcelId++;
  }
}

function resetReason(current, automatic) {
  if (!automatic && current.canReset) return 'Reset available. The conveyor will stay stopped.';
  const reasons = [];
  if (automatic) reasons.push('The demo controls Reset.');
  if (current.state !== TRIPPED) reasons.push('No trip is latched.');
  if (faults.heartbeat) reasons.push('Restore the heartbeat.');
  if (faults.guard) reasons.push('Close the guard.');
  if (faults.jam) reasons.push('Clear the parcel jam.');
  if (!current.canReset && (current.health !== HEALTHY || current.healthyMs < HOLD_MS)) {
    reasons.push('Wait for ' + HOLD_MS + ' ms of healthy samples.');
  }
  return 'Reset unavailable. ' + reasons.join(' ');
}

function renderNotice() {
  const current = observations;
  let title = 'Ready to start';
  let detail = 'Start enables motion. A fault stops the conveyor and latches the interlock.';
  let tone = '';
  if (current.state === TRIPPED) {
    tone = current.canReset ? 'warn' : 'fault';
    title = current.canReset ? 'Reset available' : (reasonLabels[current.trip] ?? 'Interlock tripped');
    detail = current.canReset
      ? 'Reset clears the latch. Press Start separately to move the conveyor.'
      : 'Clear the fault and maintain healthy samples before resetting the latch.';
  } else if (current.state === RUNNING) {
    title = 'Conveyor running';
    detail = 'The interlock is monitoring the sensor stream. Inject a fault to test it.';
  } else if (!current.canStart) {
    tone = 'warn';
    title = current.health === HEALTHY ? 'Checking sensor stability' : reasonLabels[current.health] ?? 'Checking inputs';
    detail = 'Start requires 500 ms of healthy samples with the guard closed and the belt clear.';
  }
  const notice = byId('interlock-note');
  const nextClassName = 'notice' + (tone ? ' ' + tone : '');
  if (notice.className !== nextClassName) notice.className = nextClassName;
  setText('note-title', title);
  setText('note-detail', detail);
  byId('recovery').hidden = current.state === RUNNING || current.canStart;
  const stable = Math.min(HOLD_MS, current.healthyMs);
  byId('recovery-progress').value = stable;
  setText('recovery-value', stable + ' / ' + HOLD_MS + ' ms');
}

function render() {
  const current = observations;
  const running = current.state === RUNNING;
  const latched = current.state === TRIPPED;
  const automatic = demoIndex !== null;
  metric('interlock', running ? 'Running' : latched ? 'Tripped' : current.canStart ? 'Ready' : 'Stopped',
    running || current.canStart ? 'good' : latched ? 'fault' : 'warn');
  metric('conveyor', current.motorEnabled ? 'Enabled' : 'Stopped', current.motorEnabled ? 'good' : 'neutral');
  metric('heartbeat', current.age === 0xffffffff ? '—' : current.age + ' ms',
    current.age >= 150 ? 'fault' : current.age >= 100 ? 'warn' : 'good');
  metric('sorted', String(sorted).padStart(2, '0'), 'good');
  setText('model-clock', modelTime());
  setText('run-demo', automatic ? 'Demo running' : 'Run fault demo');
  byId('run-demo').disabled = automatic;
  commands[START].disabled = automatic || running;
  commands[STOP].disabled = !running;
  commands[RESET].disabled = automatic || !current.canReset;
  setText('start-reason', automatic ? 'Start unavailable during the automatic demo.' : running ? 'Start unavailable: the conveyor is already running.' : latched ? (current.canReset ? 'Start blocked: the trip is still latched. Reset the latch first, then press Start separately.' : 'Start blocked: the trip is still latched. Clear the fault, wait for 500 ms of healthy samples, then reset the latch.') : current.canStart ? 'Start available: the conveyor is stopped and sensor inputs are healthy.' : 'Start blocked: wait for 500 ms of healthy samples.');
  setText('reset-reason', resetReason(current, automatic));
  for (const input of Object.values(inputs)) input.disabled = automatic;
  renderNotice();
  globalThis.renderClearCellScene(byId('cell-model'), { timeMs, motorEnabled: current.motorEnabled, faults, parcels });
}

function startLab(automatic = false) {
  engine.cc_reset();
  timeMs = 0;
  sequence = 0;
  sorted = 0;
  feedTime = 0;
  nextParcelId = 4;
  observations = null;
  events.length = 0;
  demoIndex = automatic ? 0 : null;
  parcels = [
    { id: 1, progress: .14, divert: false },
    { id: 2, progress: .43, divert: true },
    { id: 3, progress: .79, divert: false },
  ];
  for (const [name, input] of Object.entries(inputs)) {
    faults[name] = false;
    input.checked = false;
  }
  addEvent(automatic ? 'Demo started' : 'Lab ready', automatic
    ? 'The scenario will inject a lost heartbeat while sorting.'
    : 'The workcell is stopped. Wait for the sensor stream, then press Start.');
  updateEngine(0, true);
  render();
}

function tick() {
  timeMs += STEP_MS;
  updateEngine(0, timeMs % SAMPLE_MS === 0);
  if (demoIndex !== null && timeMs >= walkthrough[demoIndex].at) {
    walkthrough[demoIndex++].run();
    if (demoIndex === walkthrough.length) demoIndex = null;
  }
  advanceParcels();
  render();
}

async function boot() {
  if (typeof globalThis.renderClearCellScene !== 'function') throw new Error('The cell diagram could not be loaded.');
  const bytes = Uint8Array.from(atob(globalThis.CLEARCELL_WASM_BASE64), (char) => char.charCodeAt(0));
  const { instance } = await WebAssembly.instantiate(bytes);
  engine = instance.exports;
  for (const [name, input] of Object.entries(inputs)) {
    input.addEventListener('change', () => {
      setFault(name, input.checked);
      render();
    });
  }
  for (const [command, button] of Object.entries(commands)) {
    button.addEventListener('click', () => {
      const request = Number(command);
      if (request === STOP && demoIndex !== null) {
        demoIndex = null;
        addEvent('Demo interrupted', 'The operator pressed Stop.');
      }
      updateEngine(request);
      render();
    });
  }
  byId('review-demo').addEventListener('click', (event) => {
    event.preventDefault();
    const reset = byId('demo-reset');
    reset.focus({ preventScroll: true });
    reset.scrollIntoView({ block: 'end' });
  });
  byId('reset-lab').addEventListener('click', () => startLab());
  byId('reset-lab').disabled = false;
  byId('run-demo').addEventListener('click', () => startLab(true));
  startLab();
  setInterval(tick, STEP_MS);
}

boot().catch((error) => {
  setText('engine-error', 'ClearCell could not load the interlock engine. ' + error.message);
  byId('engine-error').hidden = false;
  setText('interlock', 'Offline');
  setText('start-reason', 'Start unavailable. The interlock engine is offline.');
  setText('reset-reason', 'Reset unavailable. The interlock engine is offline.');
});
