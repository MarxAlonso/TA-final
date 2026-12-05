import { describe, expect, it } from 'vitest';
import { escapeHtml, sessionAlertText, statsToText, telegramConfigured, type Stats } from '../src/reports';

const stats: Stats = {
  periodDays: 7,
  kpis: { sessions: 4, completed: 3, avgScore: 14.3, passRate: 67, aiQuestions: 9, mistakes: 5 },
  byScenario: [
    { scenarioId: 'port-down', title: 'Puerto caído', sessions: 4, completed: 3, avgScore: 14.3, passRate: 67 },
  ],
  topMistakes: [{ scenarioId: 'port-down', scenarioTitle: 'Puerto caído', stepId: 'inspect', stepTitle: 'Inspeccionar', count: 5 }],
  recent: [],
};

describe('reportes y bot', () => {
  it('statsToText resume KPIs, escenarios y errores', () => {
    const t = statsToText(stats);
    expect(t).toContain('últimos 7 días');
    expect(t).toContain('promedio: 14.3/20');
    expect(t).toContain('Puerto caído → Inspeccionar: 5');
  });

  it('escapeHtml evita inyectar etiquetas en Telegram', () => {
    expect(escapeHtml('<b>a & b</b>')).toBe('&lt;b&gt;a &amp; b&lt;/b&gt;');
  });

  it('la alerta de sesión distingue aprobado/desaprobado y lista mejoras solo si desaprueba', () => {
    const ok = sessionAlertText({ trainee: 'Ana', scenarioTitle: 'X', total: 15, mejoras: ['m1'] });
    expect(ok).toContain('aprobado');
    expect(ok).not.toContain('m1');
    const bad = sessionAlertText({ trainee: '<Eve>', scenarioTitle: 'X', total: 8, mejoras: ['m1', 'm2', 'm3'] });
    expect(bad).toContain('desaprobado');
    expect(bad).toContain('&lt;Eve&gt;');
    expect(bad).toContain('• m2');
    expect(bad).not.toContain('m3');
  });

  it('el bot queda desactivado sin token y chat id', () => {
    expect(telegramConfigured({ TELEGRAM_BOT_TOKEN: 'x' } as never)).toBe(false);
    expect(telegramConfigured({ TELEGRAM_BOT_TOKEN: 'x', TELEGRAM_CHAT_ID: '1' } as never)).toBe(true);
  });
});
