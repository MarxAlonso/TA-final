// Gemelo digital del rack.
// - Producción: un Durable Object por sesión de capacitación (cada aprendiz tiene su propio rack).
// - Local / pruebas: si TELEMETRY_URL está definido, se usa el contenedor Docker (services/telemetry-sim).
// Ambos usan el MISMO motor de simulación (state.mjs).
import { DurableObject } from 'cloudflare:workers';
import {
  createRack,
  tick,
  injectFault,
  clearFaults,
  applyFaults,
  alarms,
  type Rack,
  type Fault,
  type FaultInput,
  type Alarm,
} from '../../../services/telemetry-sim/src/state.mjs';

export type Telemetry = Rack & { alarms: Alarm[] };

const MAX_TICKS_PER_READ = 60; // 1 tick = 1 s simulado
const IDLE_CLEANUP_MS = 24 * 60 * 60 * 1000;

export class RackTwin extends DurableObject {
  private rack: Rack = createRack();
  private lastTick = 0;
  private loaded = false;

  private async load() {
    if (this.loaded) return;
    this.rack.faults = (await this.ctx.storage.get<Fault[]>('faults')) ?? [];
    applyFaults(this.rack);
    tick(this.rack);
    this.lastTick = Date.now();
    this.loaded = true;
  }

  /** La simulación avanza al leerla (sin temporizadores que mantengan vivo el objeto). */
  private advance() {
    const now = Date.now();
    const ticks = Math.min(MAX_TICKS_PER_READ, Math.floor((now - this.lastTick) / 1000));
    for (let i = 0; i < ticks; i++) tick(this.rack);
    if (ticks > 0) this.lastTick = now;
  }

  private async persist() {
    await this.ctx.storage.put('faults', this.rack.faults);
    await this.ctx.storage.setAlarm(Date.now() + IDLE_CLEANUP_MS);
  }

  async telemetry(): Promise<Telemetry> {
    await this.load();
    this.advance();
    return { ...this.rack, alarms: alarms(this.rack) };
  }

  async reset(fault?: FaultInput): Promise<void> {
    await this.load();
    clearFaults(this.rack);
    if (fault) injectFault(this.rack, fault);
    await this.persist();
  }

  async clear(): Promise<void> {
    await this.load();
    clearFaults(this.rack);
    await this.persist();
  }

  /** Limpieza: un rack sin uso durante 24 h se borra. */
  async alarm() {
    await this.ctx.storage.deleteAll();
  }
}

// ---------- Cliente común (Durable Object o contenedor) ----------
export interface TwinEnv {
  TWIN: DurableObjectNamespace<RackTwin>;
  TELEMETRY_URL?: string;
}

export interface TwinClient {
  telemetry(): Promise<Telemetry | null>;
  reset(fault?: FaultInput): Promise<void>;
  clear(): Promise<void>;
}

export function twinFor(env: TwinEnv, sessionId: string): TwinClient {
  if (env.TELEMETRY_URL) return containerTwin(env.TELEMETRY_URL);
  const stub = env.TWIN.get(env.TWIN.idFromName(sessionId || 'demo'));
  return {
    telemetry: () => stub.telemetry().catch(() => null),
    reset: (fault) => stub.reset(fault),
    clear: () => stub.clear(),
  };
}

function containerTwin(base: string): TwinClient {
  const call = (path: string, init?: RequestInit) => fetch(`${base}${path}`, init);
  return {
    async telemetry() {
      try {
        const res = await call('/telemetry');
        return res.ok ? ((await res.json()) as Telemetry) : null;
      } catch {
        return null;
      }
    },
    async reset(fault) {
      await call('/faults', { method: 'DELETE' }).catch(() => undefined);
      if (fault) {
        await call('/faults', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(fault),
        }).catch(() => undefined);
      }
    },
    async clear() {
      await call('/faults', { method: 'DELETE' }).catch(() => undefined);
    },
  };
}
