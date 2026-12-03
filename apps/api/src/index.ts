import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { SCENARIOS, getScenario } from './scenarios';
import {
  buildGuideMessages,
  buildEvaluationMessages,
  parseEvaluation,
  type ChatMessage,
  type TelemetryAlarm,
} from './prompts';

export interface Env {
  DB: D1Database;
  AI: Ai;
  AI_MODEL: string;
  TELEMETRY_URL: string;
}

const app = new Hono<{ Bindings: Env }>();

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

// ---------- Telemetría (proxy al gemelo digital en contenedor) ----------
async function telemetry(env: Env, path: string, init?: RequestInit) {
  try {
    const res = await fetch(`${env.TELEMETRY_URL}${path}`, init);
    return new Response(res.body, { status: res.status, headers: { 'content-type': 'application/json' } });
  } catch {
    return Response.json({ error: 'Gemelo digital no disponible' }, { status: 503 });
  }
}

app.get('/api/telemetry', (c) => telemetry(c.env, '/telemetry'));

async function fetchAlarms(env: Env): Promise<TelemetryAlarm[]> {
  try {
    const res = await fetch(`${env.TELEMETRY_URL}/telemetry`);
    if (!res.ok) return [];
    const data = (await res.json()) as { alarms?: TelemetryAlarm[] };
    return data.alarms ?? [];
  } catch {
    return [];
  }
}

// ---------- Sesiones de capacitación ----------
app.post('/api/sessions', async (c) => {
  const { traineeName, scenarioId } = await c.req.json<{ traineeName?: string; scenarioId?: string }>();
  const scenario = scenarioId ? getScenario(scenarioId) : undefined;
  if (!traineeName?.trim() || !scenario) {
    return c.json({ error: 'traineeName y scenarioId válidos son obligatorios' }, 400);
  }

  // Reinicia el gemelo digital e inyecta la falla del escenario.
  await fetch(`${c.env.TELEMETRY_URL}/faults`, { method: 'DELETE' }).catch(() => undefined);
  if (scenario.fault) {
    await fetch(`${c.env.TELEMETRY_URL}/faults`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(scenario.fault),
    }).catch(() => undefined);
  }

  const id = crypto.randomUUID();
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
  await c.env.DB.prepare(
    'INSERT INTO session_events (session_id, step_id, type, detail, created_at) VALUES (?, ?, ?, ?, ?)',
  )
    .bind(c.req.param('id'), stepId ?? null, type, detail ?? null, new Date().toISOString())
    .run();

  // Si el paso completado repara el equipo, se retira la falla del gemelo digital.
  if (type === 'step_completed' && stepId) {
    const session = await c.env.DB.prepare('SELECT scenario_id FROM sessions WHERE id = ?')
      .bind(c.req.param('id'))
      .first<{ scenario_id: string }>();
    const step = session ? getScenario(session.scenario_id)?.steps.find((s) => s.id === stepId) : undefined;
    if (step?.resolvesFault) {
      await fetch(`${c.env.TELEMETRY_URL}/faults`, { method: 'DELETE' }).catch(() => undefined);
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
  }>();
  const scenario = body.scenarioId ? getScenario(body.scenarioId) : undefined;
  if (!scenario || typeof body.stepIndex !== 'number' || !body.question?.trim()) {
    return c.json({ error: 'scenarioId, stepIndex y question son obligatorios' }, 400);
  }
  const messages = buildGuideMessages({
    scenario,
    stepIndex: body.stepIndex,
    question: body.question.trim(),
    alarms: await fetchAlarms(c.env),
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

// ---------- IA: evaluación final ----------
app.post('/api/sessions/:id/evaluate', async (c) => {
  const { explanation } = await c.req.json<{ explanation?: string }>();
  const session = await c.env.DB.prepare('SELECT scenario_id FROM sessions WHERE id = ?')
    .bind(c.req.param('id'))
    .first<{ scenario_id: string }>();
  const scenario = session ? getScenario(session.scenario_id) : undefined;
  if (!scenario) return c.json({ error: 'Sesión no encontrada' }, 404);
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
  return c.json(evaluation);
});

// ---------- Métricas para el dashboard ----------
app.get('/api/stats', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT scenario_id, COUNT(*) AS sessions,
            SUM(status = 'completed') AS completed,
            ROUND(AVG(score), 1) AS avg_score
     FROM sessions GROUP BY scenario_id`,
  ).all();
  return c.json(results);
});

export default app;
