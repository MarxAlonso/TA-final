// Cliente del API (Cloudflare Worker). En desarrollo, Vite redirige /api al worker local.
const BASE = import.meta.env.VITE_API_URL ?? '';

export interface ScenarioStep {
  id: string;
  title: string;
  instruction: string;
  target?: string;
}

export interface Scenario {
  id: string;
  title: string;
  summary: string;
  difficulty: string;
  steps: ScenarioStep[];
}

export interface Port {
  id: number;
  kind: 'rj45' | 'sfp';
  status: 'up' | 'down';
  error: string | null;
  speedMbps: number;
  rxMbps: number;
  txMbps: number;
}

export interface Device {
  id: string;
  type: string;
  model: string;
  tempC: number;
  fans: { id: number; status: string; rpm: number }[];
  ports: Port[];
}

export interface Alarm {
  severity: 'critical' | 'major' | 'minor';
  deviceId: string;
  message: string;
}

export interface Telemetry {
  devices: Device[];
  alarms: Alarm[];
  updatedAt: string;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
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

export interface Report {
  id: string;
  createdAt: string;
  trigger: 'cron' | 'manual' | string;
  periodDays: number;
  summary: string;
  delivered: boolean;
}

export interface Dashboard {
  periodDays: number;
  kpis: {
    sessions: number;
    completed: number;
    avgScore: number | null;
    passRate: number | null;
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
  reports: Report[];
  botConfigured: boolean;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...init?.headers },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Error ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  scenarios: () => request<Scenario[]>('/api/scenarios'),
  telemetry: (sessionId: string) =>
    request<Telemetry>(`/api/telemetry?session=${encodeURIComponent(sessionId || 'demo')}`),
  startSession: (traineeName: string, scenarioId: string) =>
    request<{ id: string }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify({ traineeName, scenarioId }),
    }),
  event: (sessionId: string, type: string, stepId?: string, detail?: string) =>
    request<{ ok: boolean; faultResolved?: boolean }>(`/api/sessions/${sessionId}/events`, {
      method: 'POST',
      body: JSON.stringify({ type, stepId, detail }),
    }),
  ask: (sessionId: string, scenarioId: string, stepIndex: number, question: string, history: ChatMessage[]) =>
    request<{ answer: string; latencyMs: number }>('/api/ai/guide', {
      method: 'POST',
      body: JSON.stringify({ sessionId, scenarioId, stepIndex, question, history }),
    }),
  dashboard: (days: number) => request<Dashboard>(`/api/dashboard?days=${days}`),
  runReport: () => request<Report>('/api/reports/run', { method: 'POST' }),
  evaluate: (sessionId: string, explanation: string) =>
    request<Evaluation>(`/api/sessions/${sessionId}/evaluate`, {
      method: 'POST',
      body: JSON.stringify({ explanation }),
    }),
};
