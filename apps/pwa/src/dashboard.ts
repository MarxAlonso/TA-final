// Panel del instructor: KPIs, gráficos de barras, sesiones recientes y automatización (reportes + bot).
import { api, type Dashboard } from './api';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const PASSING = 11;

let days = 7;
let loading = false;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const fmt = (v: number | null, suffix = '') => (v === null ? '—' : `${v}${suffix}`);
const dateFmt = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// ---------- Tooltip compartido de las barras ----------
const tip = el('div', 'viz-tip bar-tip hidden');
tip.setAttribute('role', 'status');
document.body.append(tip);

function showTip(target: HTMLElement, lines: string[]) {
  tip.replaceChildren(el('strong', '', lines[0]), ...lines.slice(1).map((l) => el('span', '', l)));
  tip.classList.remove('hidden');
  const r = target.getBoundingClientRect();
  const w = tip.offsetWidth;
  tip.style.left = `${Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8) + scrollX}px`;
  tip.style.top = `${r.top + scrollY - tip.offsetHeight - 6}px`;
}
const hideTip = () => tip.classList.add('hidden');
addEventListener('scroll', hideTip, { passive: true });

/** Barras horizontales de una sola serie: el título nombra la serie (sin leyenda). */
function barChart(
  title: string,
  rows: Array<{ label: string; value: number | null; display: string; tip: string[] }>,
  max: number,
  empty: string,
) {
  const fig = el('figure', 'bar-chart');
  fig.append(el('figcaption', '', title));
  if (!rows.length) {
    fig.append(el('p', 'muted', empty));
    return fig;
  }
  for (const r of rows) {
    const row = el('button', 'bar-row');
    row.type = 'button';
    row.setAttribute('aria-label', `${r.label}: ${r.display}`);
    const track = el('span', 'bar-track');
    const bar = el('span', 'bar');
    bar.style.width = r.value === null ? '0' : `${Math.max(1.5, (r.value / max) * 100)}%`;
    track.append(bar);
    row.append(el('span', 'bar-label', r.label), track, el('span', 'bar-value', r.display));
    row.addEventListener('pointerenter', () => showTip(row, r.tip));
    row.addEventListener('pointerleave', hideTip);
    row.addEventListener('focus', () => showTip(row, r.tip));
    row.addEventListener('blur', hideTip);
    row.addEventListener('click', () => showTip(row, r.tip)); // toque en el celular
    fig.append(row);
  }
  return fig;
}

function kpi(label: string, value: string, hint?: string) {
  const t = el('div', 'kpi');
  t.append(el('span', 'kpi-label', label), el('strong', 'kpi-value', value));
  if (hint) t.append(el('small', 'muted', hint));
  return t;
}

function table(headers: string[], rows: string[][], caption: string) {
  const wrap = el('div', 'table-wrap');
  const tb = el('table', 'data-table');
  tb.append(el('caption', 'sr-only', caption));
  const head = el('tr');
  headers.forEach((h) => head.append(el('th', '', h)));
  tb.append(el('thead'));
  tb.tHead!.append(head);
  const body = el('tbody');
  for (const r of rows) {
    const tr = el('tr');
    r.forEach((c, i) => tr.append(el('td', i > 0 && /^[\d—]/.test(c) ? 'num' : '', c)));
    body.append(tr);
  }
  tb.append(body);
  wrap.append(tb);
  return wrap;
}

function render(d: Dashboard) {
  const k = d.kpis;
  $('#dash-kpis').replaceChildren(
    kpi('Sesiones', String(k.sessions), `${k.completed} completadas`),
    kpi('Nota promedio', fmt(k.avgScore, '/20')),
    kpi('Aprobación', fmt(k.passRate, '%'), `nota ≥ ${PASSING}`),
    kpi('Preguntas a la IA', String(k.aiQuestions)),
    kpi('Errores de ubicación', String(k.mistakes), 'toques en el equipo equivocado'),
  );

  const scen = barChart(
    'Nota promedio por escenario (sobre 20)',
    d.byScenario.map((s) => ({
      label: s.title,
      value: s.avgScore,
      display: s.avgScore === null ? 'sin datos' : String(s.avgScore),
      tip: [
        s.title,
        `Nota promedio: ${fmt(s.avgScore, '/20')}`,
        `Sesiones: ${s.sessions} (${s.completed} completadas)`,
        `Aprobación: ${fmt(s.passRate, '%')}`,
      ],
    })),
    20,
    'Sin sesiones en el periodo.',
  );
  const scenTable = el('details', 'table-toggle');
  scenTable.append(
    el('summary', '', 'Ver como tabla'),
    table(
      ['Escenario', 'Sesiones', 'Completadas', 'Promedio', 'Aprobación'],
      d.byScenario.map((s) => [s.title, String(s.sessions), String(s.completed), fmt(s.avgScore), fmt(s.passRate, '%')]),
      'Resultados por escenario',
    ),
  );

  const maxMist = Math.max(1, ...d.topMistakes.map((m) => m.count));
  const mist = barChart(
    'Pasos con más errores (cantidad)',
    d.topMistakes.map((m) => ({
      label: m.stepTitle,
      value: m.count,
      display: String(m.count),
      tip: [m.stepTitle, m.scenarioTitle, `${m.count} error${m.count === 1 ? '' : 'es'}`],
    })),
    maxMist,
    'Sin errores registrados en el periodo. 👍',
  );
  $('#dash-charts').replaceChildren(scen, scenTable, mist);

  $('#dash-recent').replaceChildren(
    d.recent.length
      ? table(
          ['Aprendiz', 'Escenario', 'Estado', 'Nota', 'Inicio'],
          d.recent.map((r) => [
            r.trainee,
            r.scenarioTitle,
            r.status === 'completed' ? (r.score !== null && r.score >= PASSING ? '✅ Aprobado' : '⚠️ Desaprobado') : '⏳ En curso',
            r.score === null ? '—' : String(r.score),
            dateFmt.format(new Date(r.startedAt)),
          ]),
          'Sesiones recientes',
        )
      : el('p', 'muted', 'Aún no hay sesiones.'),
  );

  const bot = $('#dash-bot');
  bot.className = `bot-status ${d.botConfigured ? 'on' : 'off'}`;
  bot.textContent = d.botConfigured
    ? '✅ Bot de Telegram activo: avisa cada evaluación y envía los reportes.'
    : '⚪ Bot de Telegram sin configurar: los reportes se guardan aquí.';

  $('#dash-reports').replaceChildren(
    ...(d.reports.length
      ? d.reports.map((r) => {
          const card = el('article', 'report');
          const head = el('header');
          head.append(
            el('span', 'chip', r.trigger === 'cron' ? 'Automático' : 'Manual'),
            el('small', 'muted', dateFmt.format(new Date(r.createdAt))),
            el('small', 'muted', r.delivered ? '· enviado por Telegram' : ''),
          );
          card.append(head, el('p', 'report-text', r.summary));
          return card;
        })
      : [el('p', 'muted', 'Todavía no hay reportes. El primero se genera automáticamente cada día a las 08:00.')]),
  );
}

export async function loadDashboard() {
  if (loading) return;
  loading = true;
  const status = $('#dash-status');
  status.textContent = 'Cargando…';
  try {
    render(await api.dashboard(days));
    status.textContent = `Actualizado ${new Intl.DateTimeFormat('es-PE', { timeStyle: 'short' }).format(new Date())}`;
  } catch (err) {
    status.textContent = `No se pudo cargar: ${(err as Error).message}`;
  } finally {
    loading = false;
  }
}

export function setupDashboard() {
  document.querySelectorAll<HTMLButtonElement>('[data-days]').forEach((b) =>
    b.addEventListener('click', () => {
      days = Number(b.dataset.days);
      document.querySelectorAll('[data-days]').forEach((x) => x.classList.toggle('active', x === b));
      loadDashboard();
    }),
  );
  $('#dash-refresh').addEventListener('click', loadDashboard);
  const run = $<HTMLButtonElement>('#dash-run-report');
  run.addEventListener('click', async () => {
    run.disabled = true;
    run.textContent = 'Generando con IA…';
    try {
      await api.runReport();
      await loadDashboard();
    } catch (err) {
      alert((err as Error).message);
    } finally {
      run.disabled = false;
      run.textContent = 'Generar reporte ahora';
    }
  });
}
