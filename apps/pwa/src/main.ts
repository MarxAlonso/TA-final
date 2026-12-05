import './style.css';
import type * as THREE from 'three';
import { api, type ChatMessage, type Scenario, type Telemetry } from './api';
import { Rack } from './rack';
import { Viewer3D } from './viewer3d';
import { ARView, type MarkerPlacement } from './ar';
import { FreeARView, requestMotionPermission } from './ar-free';
import { setupInstall } from './install';
import { LiveLineChart, type LiveSeries } from './live-chart';
import { loadDashboard, setupDashboard } from './dashboard';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

const state = {
  scenarios: [] as Scenario[],
  scenario: undefined as Scenario | undefined,
  sessionId: '',
  stepIndex: 0,
  targetTouched: false,
  telemetry: undefined as Telemetry | undefined,
  history: [] as ChatMessage[],
  mode: '3d' as ViewMode,
  pollTimer: 0,
};

const rack = new Rack();
const stage = $('#stage');
const viewer = new Viewer3D(stage, rack, onPick);
const arView = new ARView(stage, rack, onPick, (msg) => ($('#sim-status').textContent = msg));
const freeAR = new FreeARView(stage, rack, onPick, (msg) => ($('#sim-status').textContent = msg));
type ViewMode = '3d' | 'ar' | 'free';

// ---------------- Pantallas ----------------
function show(screen: 'start' | 'sim' | 'eval' | 'dash') {
  for (const id of ['start', 'sim', 'eval', 'dash']) {
    $(`#${id}-screen`).classList.toggle('hidden', id !== screen);
  }
}

async function loadScenarios() {
  const list = $('#scenario-list');
  try {
    state.scenarios = await api.scenarios();
    list.replaceChildren(
      ...state.scenarios.map((s) => {
        const card = document.createElement('button');
        card.className = 'scenario-card';
        card.setAttribute('role', 'listitem');
        card.innerHTML = `<span class="chip"></span><strong></strong><p></p><small></small>`;
        card.querySelector('.chip')!.textContent = s.difficulty;
        card.querySelector('strong')!.textContent = s.title;
        card.querySelector('p')!.textContent = s.summary;
        card.querySelector('small')!.textContent = `${s.steps.length} pasos`;
        card.addEventListener('click', () => startScenario(s));
        return card;
      }),
    );
  } catch {
    list.innerHTML = '<p class="error">No se pudo conectar con el API. ¿Está corriendo <code>npm run dev</code> en apps/api?</p>';
  }
}

async function startScenario(scenario: Scenario) {
  const nameInput = $<HTMLInputElement>('#trainee-name');
  const name = nameInput.value.trim();
  if (!name) {
    nameInput.focus();
    nameInput.classList.add('invalid');
    return;
  }
  nameInput.classList.remove('invalid');
  localStorage.setItem('nettwin:name', name);

  try {
    const { id } = await api.startSession(name, scenario.id);
    Object.assign(state, { scenario, sessionId: id, stepIndex: 0, history: [] });
  } catch (err) {
    alert(`No se pudo iniciar la sesión: ${(err as Error).message}`);
    return;
  }

  $('#sim-title').textContent = scenario.title;
  $('#chat-log').replaceChildren($('#chat-log').firstElementChild!);
  tempChart.clear();
  trafficChart.clear();
  show('sim');
  setMode('3d');
  renderStep();
  pollTelemetry();
}

function exitScenario() {
  clearTimeout(state.pollTimer);
  stopViews();
  show('start');
}

// ---------------- Modos 3D / AR ----------------
function stopViews() {
  viewer.stop();
  arView.stop();
  freeAR.stop();
}

async function setMode(mode: ViewMode, placement: MarkerPlacement = 'table') {
  if (mode === 'ar' && !(await ARView.markerAvailable())) {
    alert('No se pudo cargar el marcador AR. Revisa tu conexión e inténtalo de nuevo. Mientras tanto usa el modo 3D.');
    return;
  }
  state.mode = mode;
  $('#btn-mode-3d').classList.toggle('active', mode === '3d');
  $('#btn-mode-ar').classList.toggle('active', mode !== '3d');
  stopViews();
  if (mode === '3d') {
    viewer.start();
    $('#sim-status').textContent = 'Modo 3D: arrastra para rotar, toca un puerto';
  } else if (mode === 'free') {
    try {
      await freeAR.start();
    } catch (err) {
      alert(`No se pudo iniciar la cámara: ${(err as Error).message}`);
      setMode('3d');
    }
  } else {
    try {
      await arView.start(placement);
    } catch (err) {
      alert(`No se pudo iniciar la cámara: ${(err as Error).message}`);
      setMode('3d');
    }
  }
}

// ---------------- Pasos ----------------
function renderStep() {
  const s = state.scenario!;
  const step = s.steps[state.stepIndex];
  $('#step-count').textContent = `Paso ${state.stepIndex + 1} de ${s.steps.length}`;
  $('#step-title').textContent = step.title;
  $('#step-instruction').textContent = step.instruction;
  $('#progress-bar').style.width = `${(state.stepIndex / s.steps.length) * 100}%`;
  state.targetTouched = !step.target;
  setFeedback(step.target ? 'Toca en el rack el elemento resaltado en azul.' : '', 'hint');
  rack.highlight(step.target);
}

function setFeedback(text: string, kind: 'hint' | 'ok' | 'error') {
  const el = $('#step-feedback');
  el.textContent = text;
  el.dataset.kind = kind;
}

async function nextStep() {
  const s = state.scenario!;
  const step = s.steps[state.stepIndex];
  if (!state.targetTouched) {
    setFeedback('Primero ubica y toca en el rack el elemento de este paso.', 'error');
    return;
  }
  const res = await api.event(state.sessionId, 'step_completed', step.id).catch(() => undefined);
  if (res?.faultResolved) setFeedback('Reparación aplicada en el gemelo digital. Verifica la telemetría.', 'ok');

  if (state.stepIndex < s.steps.length - 1) {
    state.stepIndex++;
    renderStep();
  } else {
    $('#progress-bar').style.width = '100%';
    clearTimeout(state.pollTimer);
    stopViews();
    show('eval');
  }
}

/** Interacción: el aprendiz toca un elemento del rack. */
function onPick(obj: THREE.Object3D) {
  const info = describe(obj.name);
  const panel = $('#pick-info');
  panel.textContent = info;
  panel.classList.remove('hidden');
  clearTimeout(Number(panel.dataset.timer));
  panel.dataset.timer = String(setTimeout(() => panel.classList.add('hidden'), 3500));

  const step = state.scenario?.steps[state.stepIndex];
  if (!step?.target || state.targetTouched) return;
  // Objetivo de equipo ("sw-core-01"): vale el chasis o cualquiera de sus partes.
  // Objetivo de parte ("sw-core-01:port:7"): debe coincidir exactamente.
  const isDeviceTarget = !step.target.includes(':');
  const ok = obj.name === step.target || (isDeviceTarget && obj.name.startsWith(`${step.target}:`));
  if (ok) {
    state.targetTouched = true;
    setFeedback('¡Correcto! Ese es el elemento. Realiza la acción y marca el paso como completado.', 'ok');
    api.event(state.sessionId, 'target_found', step.id, obj.name).catch(() => undefined);
  } else {
    setFeedback(`Ese no es el elemento correcto (${obj.name}). Revisa la instrucción.`, 'error');
    api.event(state.sessionId, 'mistake', step.id, obj.name).catch(() => undefined);
  }
}

function describe(name: string): string {
  const [deviceId, kind, n] = name.split(':');
  const device = state.telemetry?.devices.find((d) => d.id === deviceId);
  if (kind === 'port') {
    if (deviceId.startsWith('pp-')) return `Patch panel ${deviceId} · puerto ${n}`;
    const p = device?.ports.find((x) => x.id === Number(n));
    if (!p) return `${deviceId} · puerto ${n}`;
    const tipo = p.kind === 'sfp' ? 'SFP' : 'RJ45';
    return `${deviceId} · puerto ${n} (${tipo}) · ${p.status === 'up' ? 'UP' : 'DOWN'} · RX ${p.rxMbps} / TX ${p.txMbps} Mbps`;
  }
  if (kind === 'fan') {
    const f = device?.fans.find((x) => x.id === Number(n));
    return `${deviceId} · ventilador ${n} · ${f ? (f.status === 'ok' ? `${f.rpm} RPM` : 'FALLA') : ''}`;
  }
  return device ? `${device.model} (${deviceId}) · ${device.tempC} °C` : deviceId;
}

// ---------------- Telemetría (gemelo digital) ----------------
async function pollTelemetry() {
  try {
    const t = await api.telemetry(state.sessionId);
    state.telemetry = t;
    rack.applyTelemetry(t);
    renderTelemetry(t);
    recordTelemetry(t);
    if (state.mode === '3d') $('#sim-status').textContent = 'Gemelo digital en línea';
  } catch {
    // En modo AR la barra muestra el estado del marcador; no se sobrescribe.
    if (state.mode === '3d') $('#sim-status').textContent = 'Sin conexión con el gemelo digital';
  }
  state.pollTimer = window.setTimeout(pollTelemetry, 2000);
}

// Series históricas (IoT): un color fijo por equipo, nunca por posición.
const DEVICE_SERIES: LiveSeries[] = [
  { id: 'sw-core-01', label: 'sw-core-01', color: '#338ced' },
  { id: 'rt-edge-01', label: 'rt-edge-01', color: '#e76624' },
];
const chartsHost = $('#telemetry-charts');
const tempChart = new LiveLineChart(chartsHost, { title: 'Temperatura', unit: '°C', series: DEVICE_SERIES, minSpan: 6 });
const trafficChart = new LiveLineChart(chartsHost, {
  title: 'Tráfico total',
  unit: 'Gbps',
  series: DEVICE_SERIES,
  minSpan: 2,
});

function recordTelemetry(t: Telemetry) {
  const byId = (id: string) => t.devices.find((d) => d.id === id);
  const now = Date.parse(t.updatedAt) || Date.now();
  tempChart.push(now, DEVICE_SERIES.map((s) => byId(s.id)?.tempC ?? NaN));
  trafficChart.push(
    now,
    DEVICE_SERIES.map((s) => {
      const d = byId(s.id);
      return d ? d.ports.reduce((sum, p) => sum + p.rxMbps + p.txMbps, 0) / 1000 : NaN;
    }),
  );
}

function renderTelemetry(t: Telemetry) {
  const badge = $('#alarm-badge');
  badge.textContent = String(t.alarms.length);
  badge.classList.toggle('hidden', t.alarms.length === 0);

  $('#alarm-list').replaceChildren(
    ...(t.alarms.length
      ? t.alarms.map((a) => {
          const li = document.createElement('li');
          li.className = `alarm ${a.severity}`;
          li.textContent = `${a.severity.toUpperCase()} · ${a.deviceId} · ${a.message}`;
          return li;
        })
      : [Object.assign(document.createElement('li'), { className: 'alarm ok', textContent: 'Sin alarmas activas' })]),
  );

  $('#device-list').replaceChildren(
    ...t.devices.map((d) => {
      const up = d.ports.filter((p) => p.status === 'up').length;
      const div = document.createElement('div');
      div.className = 'device';
      div.innerHTML = `<strong></strong><span></span>`;
      div.querySelector('strong')!.textContent = `${d.id}`;
      div.querySelector('span')!.textContent =
        `${d.tempC} °C · puertos ${up}/${d.ports.length} · ventiladores ${d.fans.filter((f) => f.status === 'ok').length}/${d.fans.length}`;
      if (d.tempC >= 65) div.classList.add('hot');
      return div;
    }),
  );
}

// ---------------- Asistente IA ----------------
function addChat(role: 'user' | 'assistant' | 'meta', text: string) {
  const p = document.createElement('p');
  p.className = `chat-msg ${role}`;
  p.textContent = text;
  $('#chat-log').appendChild(p);
  $('#chat-log').scrollTop = $('#chat-log').scrollHeight;
  return p;
}

$('#chat-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>('#chat-input');
  const question = input.value.trim();
  if (!question || !state.scenario) return;
  input.value = '';
  addChat('user', question);
  const pending = addChat('assistant', 'Pensando…');
  try {
    const { answer, latencyMs } = await api.ask(state.sessionId, state.scenario.id, state.stepIndex, question, state.history);
    pending.textContent = answer;
    addChat('meta', `${(latencyMs / 1000).toFixed(1)} s`);
    state.history.push({ role: 'user', content: question }, { role: 'assistant', content: answer });
    api.event(state.sessionId, 'ai_question', state.scenario.steps[state.stepIndex].id, question).catch(() => undefined);
  } catch (err) {
    pending.textContent = `No pude responder: ${(err as Error).message}`;
  }
});

// ---------------- Evaluación ----------------
$('#btn-evaluate').addEventListener('click', async () => {
  const text = $<HTMLTextAreaElement>('#eval-input').value.trim();
  if (text.length < 30) {
    alert('Escribe una explicación un poco más completa (mínimo 30 caracteres).');
    return;
  }
  const btn = $<HTMLButtonElement>('#btn-evaluate');
  btn.disabled = true;
  btn.textContent = 'Evaluando…';
  try {
    const ev = await api.evaluate(state.sessionId, text);
    const box = $('#eval-result');
    box.classList.remove('hidden');
    box.innerHTML = `
      <div class="score"><span></span>/20</div>
      <ul class="rubric">
        <li>Diagnóstico <b>${ev.diagnostico}/8</b></li>
        <li>Procedimiento <b>${ev.procedimiento}/6</b></li>
        <li>Seguridad <b>${ev.seguridad}/3</b></li>
        <li>Verificación <b>${ev.verificacion}/3</b></li>
      </ul>
      <p class="feedback-text"></p>
      <button id="btn-home" class="primary">Volver al inicio</button>`;
    box.querySelector('.score span')!.textContent = String(ev.total);
    box.querySelector('.feedback-text')!.textContent = ev.retroalimentacion;
    box.querySelector('#btn-home')!.addEventListener('click', () => {
      box.classList.add('hidden');
      $<HTMLTextAreaElement>('#eval-input').value = '';
      show('start');
    });
  } catch (err) {
    alert(`No se pudo evaluar: ${(err as Error).message}`);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Enviar a evaluación';
  }
});

// ---------------- Eventos generales ----------------
document.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((tab) =>
  tab.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b === tab));
    document.querySelectorAll<HTMLElement>('.tab-panel').forEach((p) =>
      p.classList.toggle('hidden', p.dataset.panel !== tab.dataset.tab),
    );
  }),
);
$('#btn-next').addEventListener('click', nextStep);
$('#btn-dashboard').addEventListener('click', () => {
  show('dash');
  loadDashboard();
});
$('#dash-back').addEventListener('click', () => show('start'));
setupDashboard();
$('#btn-exit').addEventListener('click', exitScenario);
$('#btn-mode-3d').addEventListener('click', () => setMode('3d'));
// Antes de abrir la cámara: ventana para ver/descargar el marcador y elegir dónde está.
const arSetup = $<HTMLDialogElement>('#ar-setup');
const arChoice = () =>
  arSetup.querySelector<HTMLInputElement>('input[name="armode"]:checked')!.value as 'marker' | 'free';
const syncArChoice = () => {
  $('#marker-steps').classList.toggle('hidden', arChoice() !== 'marker');
  $('#free-steps').classList.toggle('hidden', arChoice() !== 'free');
};
arSetup.querySelectorAll('input[name="armode"]').forEach((r) => r.addEventListener('change', syncArChoice));
$('#btn-mode-ar').addEventListener('click', () => {
  if (state.mode !== '3d') return;
  const saved = (localStorage.getItem('nettwin:placement') as MarkerPlacement) ?? 'screen';
  arSetup.querySelector<HTMLInputElement>(`input[name="placement"][value="${saved}"]`)!.checked = true;
  const savedMode = localStorage.getItem('nettwin:armode') ?? 'marker';
  arSetup.querySelector<HTMLInputElement>(`input[name="armode"][value="${savedMode}"]`)!.checked = true;
  syncArChoice();
  arSetup.showModal();
});
$('#ar-cancel').addEventListener('click', () => arSetup.close());
$('#ar-start').addEventListener('click', async () => {
  const choice = arChoice();
  localStorage.setItem('nettwin:armode', choice);
  if (choice === 'free') {
    await requestMotionPermission(); // iOS: debe pedirse dentro del clic
    arSetup.close();
    setMode('free');
    return;
  }
  const placement = arSetup.querySelector<HTMLInputElement>('input[name="placement"]:checked')!.value as MarkerPlacement;
  localStorage.setItem('nettwin:placement', placement);
  arSetup.close();
  setMode('ar', placement);
});
$('#marker-url').textContent = `${location.host}/marcador`;

$<HTMLInputElement>('#trainee-name').value = localStorage.getItem('nettwin:name') ?? '';
loadScenarios();
setupInstall();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js');
}
