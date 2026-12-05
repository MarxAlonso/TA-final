// Tipos del motor de simulación (state.mjs), compartido por el contenedor Docker y el Durable Object.
export interface Fan { id: number; status: 'ok' | 'failed'; rpm: number }
export interface Port {
  id: number;
  kind: 'rj45' | 'sfp';
  status: 'up' | 'down';
  speedMbps: number;
  rxMbps: number;
  txMbps: number;
  error?: string | null;
}
export interface Device { id: string; type: string; model: string; tempC: number; fans: Fan[]; ports: Port[] }
export interface Fault { id: string; type: string; deviceId: string; portId: number | null; createdAt: string }
export interface Rack { devices: Device[]; faults: Fault[]; updatedAt: string }
export interface Alarm { severity: 'critical' | 'major' | 'minor'; deviceId: string; message: string }
export interface FaultInput { type: string; deviceId: string; portId?: number }

export const FAULT_TYPES: string[];
export function createRack(): Rack;
export function injectFault(rack: Rack, input: FaultInput): Fault;
export function clearFaults(rack: Rack, faultId?: string): void;
export function applyFaults(rack: Rack): void;
export function tick(rack: Rack): Rack;
export function alarms(rack: Rack): Alarm[];
