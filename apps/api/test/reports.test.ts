import { describe, expect, it } from 'vitest';
import { statsToText, type Stats } from '../src/reports';

const stats: Stats = {
  periodDays: 7,
  kpis: { sessions: 4, completed: 3, avgScore: 14.3, passRate: 67, aiQuestions: 9, mistakes: 5 },
  byScenario: [
    { scenarioId: 'port-down', title: 'Puerto caído', sessions: 4, completed: 3, avgScore: 14.3, passRate: 67 },
  ],
  topMistakes: [{ scenarioId: 'port-down', scenarioTitle: 'Puerto caído', stepId: 'inspect', stepTitle: 'Inspeccionar', count: 5 }],
  recent: [],
};

describe('reportes', () => {
  it('statsToText resume KPIs, escenarios y errores para la IA', () => {
    const t = statsToText(stats);
    expect(t).toContain('últimos 7 días');
    expect(t).toContain('promedio: 14.3/20');
    expect(t).toContain('Puerto caído → Inspeccionar: 5');
  });

  it('statsToText indica cuando no hay errores', () => {
    expect(statsToText({ ...stats, topMistakes: [] })).toContain('Sin errores registrados');
  });
});
