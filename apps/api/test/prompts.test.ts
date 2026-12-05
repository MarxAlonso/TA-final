import { describe, expect, it } from 'vitest';
import { buildGuideMessages, buildEvaluationMessages, parseEvaluation } from '../src/prompts';
import { SCENARIOS, getScenario } from '../src/scenarios';
import { app } from '../src/index';

const scenario = getScenario('port-down')!;

describe('buildGuideMessages', () => {
  it('incluye el paso actual, la telemetría y la pregunta', () => {
    const msgs = buildGuideMessages({
      scenario,
      stepIndex: 1,
      question: '¿Qué reviso primero?',
      alarms: [{ severity: 'major', deviceId: 'sw-core-01', message: 'Puerto 7 sin enlace' }],
    });
    expect(msgs[0].role).toBe('system');
    expect(msgs[0].content).toContain('PASO ACTUAL (2/5): Inspeccionar el puerto');
    expect(msgs[0].content).toContain('Puerto 7 sin enlace');
    expect(msgs.at(-1)).toEqual({ role: 'user', content: '¿Qué reviso primero?' });
  });

  it('limita el historial a los últimos 6 mensajes', () => {
    const history = Array.from({ length: 10 }, (_, i) => ({ role: 'user' as const, content: `m${i}` }));
    const msgs = buildGuideMessages({ scenario, stepIndex: 0, question: 'x', history });
    expect(msgs).toHaveLength(1 + 6 + 1);
  });

  it('rechaza un paso inexistente', () => {
    expect(() => buildGuideMessages({ scenario, stepIndex: 99, question: 'x' })).toThrow();
  });
});

describe('parseEvaluation', () => {
  it('extrae JSON rodeado de texto, acota puntajes y recalcula el total', () => {
    const raw = 'Aquí está: {"diagnostico":12,"procedimiento":5,"seguridad":-1,"verificacion":3,"total":99,"fortalezas":["a"],"mejoras":[],"retroalimentacion":"ok"}';
    const ev = parseEvaluation(raw);
    expect(ev.diagnostico).toBe(8);
    expect(ev.seguridad).toBe(0);
    expect(ev.total).toBe(8 + 5 + 0 + 3);
  });

  it('acepta la respuesta ya parseada como objeto (Workers AI)', () => {
    const ev = parseEvaluation({ diagnostico: 7, procedimiento: 6, seguridad: 2, verificacion: 3, fortalezas: ['x'] });
    expect(ev.total).toBe(18);
    expect(ev.mejoras).toEqual([]);
  });

  it('falla si no hay JSON', () => {
    expect(() => parseEvaluation('sin json')).toThrow();
  });

  it('el prompt de evaluación incluye la explicación del aprendiz', () => {
    const msgs = buildEvaluationMessages(scenario, 'Cambié el cable');
    expect(msgs[1].content).toContain('Cambié el cable');
  });
});

describe('rutas HTTP', () => {
  it('GET /health', async () => {
    const res = await app.request('/health');
    expect(res.status).toBe(200);
  });

  it('GET /api/scenarios no expone las notas del experto ni la falla', async () => {
    const res = await app.request('/api/scenarios');
    const data = (await res.json()) as Array<Record<string, unknown>>;
    expect(data).toHaveLength(SCENARIOS.length);
    const text = JSON.stringify(data);
    expect(text).not.toContain('expertNote');
    expect(text).not.toContain('"fault"');
  });
});
