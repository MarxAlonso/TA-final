import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { SCENARIOS, getScenario } from './scenarios';
import { buildGuideMessages, buildEvaluationMessages, parseEvaluation, type ChatMessage } from './prompts';
import { RackTwin, twinFor } from './twin';
import {
  collectStats,
  generateReport,
  listReports,
  sendTelegram,
  sessionAlertText,
  telegramConfigured,
} from './reports';

export { RackTwin };

export interface Env {
  DB: D1Database;
  AI: Ai;
  AI_MODEL: string;
  TWIN: DurableObjectNamespace<RackTwin>;
  /** Solo en local: URL del contenedor Docker del gemelo digital (definir en .dev.vars). */
  TELEMETRY_URL?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
}

export const app = new Hono<{ Bindings: Env }>();

app.use('*', cors());

app.get('/health', (c) => c.json({ ok: true, service: 'nettwin-api' }));

// ---------- Escenarios ----------
app.get('/api/scenarios', (c) =>
  c.json(
    SCENARIOS.map(({ steps, fault: _fault, ...rest }) => ({
      ...rest,
      steps: steps.map(({ expertNote: _note, resolvesFault: _r, ...s }) => s), // solo datos para el aprendiz
    })),
  ),
);

// ---------- Telemetría del gemelo digital (un rack por sesión) ----------
app.get('/api/telemetry', async (c) => {
  const data = await twinFor(c.env, c.req.query('session') ?? 'demo').telemetry();
  return data ? c.json(data) : c.json({ error: 'Gemelo digital no disponible' }, 503);
});

// ---------- Sesiones de capacitación ----------
app.post('/api/sessions', async (c) => {
  const { traineeName, scenarioId } = await c.req.json<{ traineeName?: string; scenarioId?: string }>();
  const scenario = scenarioId ? getScenario(scenarioId) : undefined;
  if (!traineeName?.trim() || !scenario) {
    return c.json({ error: 'traineeName y scenarioId válidos son obligatorios' }, 400);
  }

  const id = crypto.randomUUID();
  // Rack nuevo para la sesión, con la falla del escenario inyectada.
  await twinFor(c.env, id).reset(scenario.fault);

  await c.env.DB.prepare(
    'INSERT INTO sessions (id, trainee_name, scenario_id, status, started_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(id, traineeName.trim(), scenario.id, 'in_progress', new Date().toISOString())
    .run();
  return c.json({ id, scenarioId: scenario.id }, 201);
});

app.post('/api/sessions/:id/events', async (c) => {
  const { stepId, type, detail } = await c.req.json<{ stepId?: string; type?: string; detail?: string }>();
  if (!type) return c.json({ error: 'type es obligatorio' }, 400);
  const sessionId = c.req.param('id');
  await c.env.DB.prepare(
    'INSERT INTO session_events (session_id, step_id, type, detail, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(sessionId, stepId ?? null, type, detail ?? null, new Date().toISOString())
    .run();

  // Si el paso completado repara el equipo, se retira la falla del gemelo digital.
  if (type === 'step_completed' && stepId) {
    const session = await c.env.DB.prepare('SELECT scenario_id FROM sessions WHERE id = ?')
      .bind(sessionId)
      .first<{ scenario_id: string }>();
    const step = session ? getScenario(session.scenario_id)?.steps.find((s) => s.id === stepId) : undefined;
    if (step?.resolvesFault) {
      await twinFor(c.env, sessionId).clear();
      return c.json({ ok: true, faultResolved: true }, 201);
    }
  }
  return c.json({ ok: true }, 201);
});

// ---------- IA: tutor contextual ----------
app.post('/api/ai/guide', async (c) => {
  const body = await c.req.json<{
    scenarioId?: string;
    stepIndex?: number;
    question?: string;
    history?: ChatMessage[];
    sessionId?: string;
  }>();
  const scenario = body.scenarioId ? getScenario(body.scenarioId) : undefined;
  if (!scenario || typeof body.stepIndex !== 'number' || !body.question?.trim()) {
    return c.json({ error: 'scenarioId, stepIndex y question son obligatorios' }, 400);
  }
  const telemetry = await twinFor(c.env, body.sessionId ?? 'demo').telemetry();
  const messages = buildGuideMessages({
    scenario,
    stepIndex: body.stepIndex,
    question: body.question.trim(),
    alarms: telemetry?.alarms ?? [],
    history: body.history,
  });
  const started = Date.now();
  const result = (await c.env.AI.run(c.env.AI_MODEL as keyof AiModels, {
    messages,
    max_tokens: 300,
    temperature: 0.3,
  } as never)) as { response?: string };
  return c.json({ answer: result.response ?? '', latencyMs: Date.now() - started });
});

// ---------- IA: evaluación final + alerta al instructor ----------
app.post('/api/sessions/:id/evaluate', async (c) => {
  const { explanation } = await c.req.json<{ explanation?: string }>();
  const session = await c.env.DB.prepare('SELECT scenario_id, trainee_name FROM sessions WHERE id = ?')
    .bind(c.req.param('id'))
    .first<{ scenario_id: string; trainee_name: string }>();
  const scenario = session ? getScenario(session.scenario_id) : undefined;
  if (!session || !scenario) return c.json({ error: 'Sesión no encontrada' }, 404);
  if (!explanation?.trim()) return c.json({ error: 'explanation es obligatorio' }, 400);

  const result = (await c.env.AI.run(c.env.AI_MODEL as keyof AiModels, {
    messages: buildEvaluationMessages(scenario, explanation.trim()),
    max_tokens: 500,
    temperature: 0.1,
  } as never)) as { response?: unknown };

  let evaluation;
  try {
    evaluation = parseEvaluation(result.response);
  } catch {
    return c.json({ error: 'El modelo no devolvió una evaluación válida, intenta de nuevo' }, 502);
  }
  await c.env.DB.prepare(
    'UPDATE sessions SET status = ?, score = ?, evaluation = ?, finished_at = ? WHERE id = ?',
  )
    .bind('completed', evaluation.total, JSON.stringify(evaluation), new Date().toISOString(), c.req.param('id'))
    .run();

  // Bot: aviso al instructor sin retrasar la respuesta al aprendiz.
  c.executionCtx.waitUntil(
    sendTelegram(
      c.env,
      sessionAlertText({
        trainee: session.trainee_name,
        scenarioTitle: scenario.title,
        total: evaluation.total,
        mejoras: evaluation.mejoras,
      }),
    ),
  );
  return c.json(evaluation);
});

// ---------- Dashboard del instructor ----------
app.get('/api/dashboard', async (c) => {
  const days = Math.min(90, Math.max(1, Number(c.req.query('days') ?? 7) || 7));
  const [stats, reports] = await Promise.all([collectStats(c.env.DB, days), listReports(c.env.DB)]);
  return c.json({ ...stats, reports, botConfigured: telegramConfigured(c.env) });
});

// Compatibilidad: métricas simples por escenario.
app.get('/api/stats', async (c) => c.json((await collectStats(c.env.DB, 3650)).byScenario));

// ---------- Reportes automáticos ----------
app.get('/api/reports', async (c) => c.json(await listReports(c.env.DB, 10)));

app.post('/api/reports/run', async (c) => {
  // Evita abuso: como mínimo 30 s entre reportes manuales.
  const last = await c.env.DB.prepare(
    "SELECT created_at FROM reports WHERE source = 'manual' ORDER BY created_at DESC LIMIT 1",
  ).first<{ created_at: string }>();
  if (last && Date.now() - Date.parse(last.created_at) < 30_000) {
    return c.json({ error: 'Espera unos segundos antes de generar otro reporte' }, 429);
  }
  return c.json(await generateReport(c.env, 'manual'), 201);
});

export default {
  fetch: app.fetch,
  /** Cron Trigger: reporte diario automático (ver "triggers" en wrangler.jsonc). */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(generateReport(env, 'cron'));
  },
} satisfies ExportedHandler<Env>;
