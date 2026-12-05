// Automatización: métricas del dashboard, reporte periódico redactado por IA y bot de alertas (Telegram).
import { SCENARIOS, getScenario } from './scenarios';

export const PASSING_SCORE = 11; // escala vigesimal: aprobado desde 11

export interface ReportEnv {
  DB: D1Database;
  AI: Ai;
  AI_MODEL: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
}

export interface Stats {
  periodDays: number;
  kpis: {
    sessions: number;
    completed: number;
    avgScore: number | null;
    passRate: number | null; // 0-100, sobre sesiones completadas
    aiQuestions: number;
    mistakes: number;
  };
  byScenario: Array<{
    scenarioId: string;
    title: string;
    sessions: number;
    completed: number;
    avgScore: number | null;
    passRate: number | null;
  }>;
  topMistakes: Array<{ scenarioId: string; scenarioTitle: string; stepId: string; stepTitle: string; count: number }>;
  recent: Array<{ trainee: string; scenarioTitle: string; status: string; score: number | null; startedAt: string }>;
}

const pct = (part: number, total: number) => (total ? Math.round((part / total) * 100) : null);

export async function collectStats(db: D1Database, periodDays = 7): Promise<Stats> {
  const since = new Date(Date.now() - periodDays * 86_400_000).toISOString();

  const [scen, mist, recent, ai] = await db.batch([
    db
      .prepare(
        `SELECT scenario_id, COUNT(*) AS sessions,
                SUM(status = 'completed') AS completed,
                ROUND(AVG(score), 1) AS avg_score,
                SUM(score >= ?) AS passed
         FROM sessions WHERE started_at >= ? GROUP BY scenario_id`,
      )
      .bind(PASSING_SCORE, since),
    db
      .prepare(
        `SELECT s.scenario_id, e.step_id, COUNT(*) AS n
         FROM session_events e JOIN sessions s ON s.id = e.session_id
         WHERE e.type = 'mistake' AND e.created_at >= ?
         GROUP BY s.scenario_id, e.step_id ORDER BY n DESC LIMIT 5`,
      )
      .bind(since),
    db
      .prepare(
        `SELECT trainee_name, scenario_id, status, score, started_at
         FROM sessions ORDER BY started_at DESC LIMIT 10`,
      ),
    db
      .prepare(
        `SELECT SUM(type = 'ai_question') AS ai, SUM(type = 'mistake') AS mistakes
         FROM session_events WHERE created_at >= ?`,
      )
      .bind(since),
  ]);

  type ScenRow = { scenario_id: string; sessions: number; completed: number; avg_score: number | null; passed: number };
  const rows = (scen.results ?? []) as ScenRow[];
  const byScenario = SCENARIOS.map((s) => {
    const r = rows.find((x) => x.scenario_id === s.id);
    return {
      scenarioId: s.id,
      title: s.title,
      sessions: r?.sessions ?? 0,
      completed: r?.completed ?? 0,
      avgScore: r?.avg_score ?? null,
      passRate: r ? pct(r.passed ?? 0, r.completed ?? 0) : null,
    };
  });

  const totals = rows.reduce(
    (a, r) => ({
      sessions: a.sessions + r.sessions,
      completed: a.completed + (r.completed ?? 0),
      passed: a.passed + (r.passed ?? 0),
      scoreSum: a.scoreSum + (r.avg_score ?? 0) * (r.completed ?? 0),
    }),
    { sessions: 0, completed: 0, passed: 0, scoreSum: 0 },
  );
  const aiRow = (ai.results?.[0] ?? {}) as { ai?: number; mistakes?: number };

  return {
    periodDays,
    kpis: {
      sessions: totals.sessions,
      completed: totals.completed,
      avgScore: totals.completed ? Math.round((totals.scoreSum / totals.completed) * 10) / 10 : null,
      passRate: pct(totals.passed, totals.completed),
      aiQuestions: aiRow.ai ?? 0,
      mistakes: aiRow.mistakes ?? 0,
    },
    byScenario,
    topMistakes: ((mist.results ?? []) as Array<{ scenario_id: string; step_id: string; n: number }>).map((m) => {
      const sc = getScenario(m.scenario_id);
      return {
        scenarioId: m.scenario_id,
        scenarioTitle: sc?.title ?? m.scenario_id,
        stepId: m.step_id,
        stepTitle: sc?.steps.find((st) => st.id === m.step_id)?.title ?? m.step_id,
        count: m.n,
      };
    }),
    recent: ((recent.results ?? []) as Array<{
      trainee_name: string;
      scenario_id: string;
      status: string;
      score: number | null;
      started_at: string;
    }>).map((r) => ({
      trainee: r.trainee_name,
      scenarioTitle: getScenario(r.scenario_id)?.title ?? r.scenario_id,
      status: r.status,
      score: r.score,
      startedAt: r.started_at,
    })),
  };
}

// ---------- Reporte ----------
export function statsToText(s: Stats): string {
  const k = s.kpis;
  const lines = [
    `Periodo: últimos ${s.periodDays} días`,
    `Sesiones: ${k.sessions} · completadas: ${k.completed} · promedio: ${k.avgScore ?? '—'}/20 · aprobación: ${k.passRate ?? '—'}%`,
    `Preguntas a la IA: ${k.aiQuestions} · errores al ubicar elementos: ${k.mistakes}`,
    'Por escenario:',
    ...s.byScenario.map(
      (b) => `- ${b.title}: ${b.sessions} sesiones, promedio ${b.avgScore ?? '—'}, aprobación ${b.passRate ?? '—'}%`,
    ),
    'Pasos con más errores:',
    ...(s.topMistakes.length
      ? s.topMistakes.map((m) => `- ${m.scenarioTitle} → ${m.stepTitle}: ${m.count}`)
      : ['- Sin errores registrados']),
  ];
  return lines.join('\n');
}

const REPORT_SYSTEM = `Eres el coordinador de capacitación técnica de un data center. Redactas un reporte breve para el instructor a partir de métricas de un simulador de mantenimiento de redes.
Escribe en español, máximo 120 palabras, en 3 a 5 viñetas que empiecen con "• ":
1) estado general, 2) escenario o paso más problemático, 3) una o dos acciones concretas recomendadas.
Usa SOLO los datos entregados. Si no hay sesiones, dilo y recomienda programar práctica.`;

export interface Report {
  id: string;
  createdAt: string;
  trigger: 'cron' | 'manual';
  periodDays: number;
  summary: string;
  stats: Stats;
  delivered: boolean;
}

export async function generateReport(env: ReportEnv, trigger: Report['trigger'], periodDays = 7): Promise<Report> {
  const stats = await collectStats(env.DB, periodDays);
  const statsText = statsToText(stats);

  let summary: string;
  try {
    const out = (await env.AI.run(env.AI_MODEL as keyof AiModels, {
      messages: [
        { role: 'system', content: REPORT_SYSTEM },
        { role: 'user', content: statsText },
      ],
      max_tokens: 350,
      temperature: 0.2,
    } as never)) as { response?: unknown };
    summary = String(out.response ?? '').trim() || statsText;
  } catch {
    summary = statsText; // si la IA falla, el reporte sale igual con las cifras
  }

  const report: Report = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    trigger,
    periodDays,
    summary,
    stats,
    delivered: false,
  };

  report.delivered = await sendTelegram(
    env,
    `<b>📊 Reporte NetTwin AR</b> (${trigger === 'cron' ? 'automático' : 'manual'})\n\n${escapeHtml(summary)}\n\n<i>${escapeHtml(
      `Sesiones ${stats.kpis.sessions} · promedio ${stats.kpis.avgScore ?? '—'}/20 · aprobación ${stats.kpis.passRate ?? '—'}%`,
    )}</i>`,
  );

  await env.DB.prepare(
    'INSERT INTO reports (id, created_at, source, period_days, summary, stats, delivered) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
    .bind(report.id, report.createdAt, trigger, periodDays, summary, JSON.stringify(stats), report.delivered ? 1 : 0)
    .run();
  return report;
}

export async function listReports(db: D1Database, limit = 5) {
  const { results } = await db
    .prepare('SELECT id, created_at, source, period_days, summary, delivered FROM reports ORDER BY created_at DESC LIMIT ?')
    .bind(limit)
    .all<{ id: string; created_at: string; source: string; period_days: number; summary: string; delivered: number }>();
  return (results ?? []).map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    trigger: r.source,
    periodDays: r.period_days,
    summary: r.summary,
    delivered: !!r.delivered,
  }));
}

// ---------- Bot de alertas ----------
export function telegramConfigured(env: ReportEnv) {
  return Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID);
}

export function escapeHtml(text: string) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export async function sendTelegram(env: ReportEnv, html: string): Promise<boolean> {
  if (!telegramConfigured(env)) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: html, parse_mode: 'HTML' }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function sessionAlertText(p: { trainee: string; scenarioTitle: string; total: number; mejoras: string[] }) {
  const passed = p.total >= PASSING_SCORE;
  const head = passed ? '✅ <b>Escenario aprobado</b>' : '⚠️ <b>Escenario desaprobado</b>';
  const tips = p.mejoras.slice(0, 2).map((m) => `• ${escapeHtml(m)}`).join('\n');
  return `${head}\n👤 ${escapeHtml(p.trainee)}\n🧩 ${escapeHtml(p.scenarioTitle)}\n🎯 Nota: <b>${p.total}/20</b>${
    !passed && tips ? `\n\nA reforzar:\n${tips}` : ''
  }`;
}
