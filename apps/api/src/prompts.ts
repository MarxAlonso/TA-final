// Prompt engineering: los prompts se construyen con el contexto exacto del escenario,
// el paso actual y la telemetría en vivo, para que la IA no responda de forma genérica.
import type { Scenario } from './scenarios';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface TelemetryAlarm {
  severity: string;
  deviceId: string;
  message: string;
}

const GUIDE_SYSTEM = `Eres "Ing. NetTwin", un ingeniero senior de redes y data center que capacita a técnicos novatos dentro de un simulador de realidad aumentada.

Reglas:
- Responde SIEMPRE en español, en máximo 4 oraciones, claras y prácticas.
- Céntrate en el PASO ACTUAL del procedimiento. No adelantes pasos futuros salvo que te lo pidan.
- Usa método socrático: si el aprendiz pide la respuesta directa del diagnóstico, dale primero una pista; solo da la solución si insiste.
- Menciona las normas de seguridad (ESD, láser de fibra, hot-swap) cuando apliquen al paso.
- Usa la telemetría proporcionada como fuente de verdad; no inventes datos de equipos.
- Si la pregunta no tiene relación con redes o con el escenario, redirige amablemente al ejercicio.`;

export function buildGuideMessages(params: {
  scenario: Scenario;
  stepIndex: number;
  question: string;
  alarms?: TelemetryAlarm[];
  history?: ChatMessage[];
}): ChatMessage[] {
  const { scenario, stepIndex, question, alarms = [], history = [] } = params;
  const step = scenario.steps[stepIndex];
  if (!step) throw new Error(`Paso inválido: ${stepIndex}`);

  const procedure = scenario.steps
    .map((s, i) => `${i + 1}. ${s.title}${i === stepIndex ? '  ← PASO ACTUAL' : ''}`)
    .join('\n');

  const alarmText = alarms.length
    ? alarms.map((a) => `- [${a.severity}] ${a.deviceId}: ${a.message}`).join('\n')
    : '- Sin alarmas activas';

  const context = `ESCENARIO: ${scenario.title}
Situación: ${scenario.summary}

PROCEDIMIENTO:
${procedure}

PASO ACTUAL (${stepIndex + 1}/${scenario.steps.length}): ${step.title}
Instrucción al aprendiz: ${step.instruction}
Nota del experto (úsala para guiar, no la copies textual): ${step.expertNote}

TELEMETRÍA EN VIVO DEL RACK:
${alarmText}`;

  return [
    { role: 'system', content: `${GUIDE_SYSTEM}\n\n${context}` },
    ...history.slice(-6),
    { role: 'user', content: question },
  ];
}

const EVAL_SYSTEM = `Eres un evaluador técnico de capacitación en redes. Evalúas la explicación que da un aprendiz al terminar un escenario de mantenimiento.

Califica con esta rúbrica (total 20):
- diagnostico (0-8): identificó correctamente la causa raíz.
- procedimiento (0-6): describió los pasos en orden correcto.
- seguridad (0-3): mencionó las precauciones de seguridad aplicables.
- verificacion (0-3): explicó cómo verificó que el problema quedó resuelto.

Responde ÚNICAMENTE con un objeto JSON válido, sin texto adicional, con esta forma exacta:
{"diagnostico":n,"procedimiento":n,"seguridad":n,"verificacion":n,"total":n,"fortalezas":["..."],"mejoras":["..."],"retroalimentacion":"..."}`;

export function buildEvaluationMessages(scenario: Scenario, explanation: string): ChatMessage[] {
  const expected = scenario.steps
    .map((s, i) => `${i + 1}. ${s.title}: ${s.expertNote}`)
    .join('\n');
  return [
    { role: 'system', content: EVAL_SYSTEM },
    {
      role: 'user',
      content: `ESCENARIO: ${scenario.title}\n${scenario.summary}\n\nPROCEDIMIENTO ESPERADO (referencia del experto):\n${expected}\n\nEXPLICACIÓN DEL APRENDIZ:\n"""${explanation}"""`,
    },
  ];
}

export interface Evaluation {
  diagnostico: number;
  procedimiento: number;
  seguridad: number;
  verificacion: number;
  total: number;
  fortalezas: string[];
  mejoras: string[];
  retroalimentacion: string;
}

const LIMITS = { diagnostico: 8, procedimiento: 6, seguridad: 3, verificacion: 3 } as const;

/**
 * Extrae y valida la evaluación del modelo; acota puntajes y recalcula el total.
 * Workers AI puede devolver `response` como texto o ya parseado como objeto JSON.
 */
export function parseEvaluation(raw: unknown): Evaluation {
  let data: Record<string, unknown>;
  if (raw && typeof raw === 'object') {
    data = raw as Record<string, unknown>;
  } else {
    const match = String(raw ?? '').match(/\{[\s\S]*\}/);
    if (!match) throw new Error('La respuesta del modelo no contiene JSON');
    data = JSON.parse(match[0]);
  }
  const clamp = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
  const scores = {
    diagnostico: clamp(data.diagnostico, LIMITS.diagnostico),
    procedimiento: clamp(data.procedimiento, LIMITS.procedimiento),
    seguridad: clamp(data.seguridad, LIMITS.seguridad),
    verificacion: clamp(data.verificacion, LIMITS.verificacion),
  };
  const asList = (v: unknown) => (Array.isArray(v) ? v.map(String).slice(0, 5) : []);
  return {
    ...scores,
    total: scores.diagnostico + scores.procedimiento + scores.seguridad + scores.verificacion,
    fortalezas: asList(data.fortalezas),
    mejoras: asList(data.mejoras),
    retroalimentacion: String(data.retroalimentacion ?? ''),
  };
}
