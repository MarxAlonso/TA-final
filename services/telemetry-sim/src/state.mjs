// Estado simulado del rack (gemelo digital). Sin dependencias externas.

export const FAULT_TYPES = ['port_down', 'sfp_failure', 'overheat', 'fan_failure', 'high_traffic'];

const DEVICE_SPECS = [
  { id: 'sw-core-01', type: 'switch', model: 'Switch 24p + 4 SFP', ports: 24, sfpPorts: 4 },
  { id: 'rt-edge-01', type: 'router', model: 'Router de borde', ports: 4, sfpPorts: 2 },
];

function rand(min, max) {
  return Math.random() * (max - min) + min;
}

function round(n, d = 1) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

export function createRack() {
  const devices = DEVICE_SPECS.map((spec) => ({
    id: spec.id,
    type: spec.type,
    model: spec.model,
    tempC: round(rand(38, 44)),
    fans: [{ id: 1, status: 'ok', rpm: 6000 }, { id: 2, status: 'ok', rpm: 6000 }],
    ports: [
      ...Array.from({ length: spec.ports }, (_, i) => ({
        id: i + 1, kind: 'rj45', status: 'up', speedMbps: 1000, rxMbps: 0, txMbps: 0,
      })),
      ...Array.from({ length: spec.sfpPorts }, (_, i) => ({
        id: spec.ports + i + 1, kind: 'sfp', status: 'up', speedMbps: 10000, rxMbps: 0, txMbps: 0,
      })),
    ],
  }));
  return { devices, faults: [], updatedAt: new Date().toISOString() };
}

function findDevice(rack, deviceId) {
  const device = rack.devices.find((d) => d.id === deviceId);
  if (!device) throw new Error(`Dispositivo no encontrado: ${deviceId}`);
  return device;
}

function findPort(device, portId) {
  const port = device.ports.find((p) => p.id === Number(portId));
  if (!port) throw new Error(`Puerto no encontrado: ${device.id}/${portId}`);
  return port;
}

/** Inyecta una falla. Devuelve la falla registrada. */
export function injectFault(rack, { type, deviceId, portId }) {
  if (!FAULT_TYPES.includes(type)) throw new Error(`Tipo de falla inválido: ${type}`);
  const device = findDevice(rack, deviceId);
  const needsPort = ['port_down', 'sfp_failure', 'high_traffic'].includes(type);
  if (needsPort) {
    const port = findPort(device, portId);
    if (type === 'sfp_failure' && port.kind !== 'sfp') {
      throw new Error(`El puerto ${portId} no es SFP`);
    }
  }
  const fault = {
    id: crypto.randomUUID(),
    type,
    deviceId,
    portId: needsPort ? Number(portId) : null,
    createdAt: new Date().toISOString(),
  };
  rack.faults.push(fault);
  applyFaults(rack);
  return fault;
}

export function clearFaults(rack, faultId) {
  rack.faults = faultId ? rack.faults.filter((f) => f.id !== faultId) : [];
  applyFaults(rack);
}

/** Recalcula el estado a partir de las fallas activas (estado base + fallas). */
export function applyFaults(rack) {
  for (const device of rack.devices) {
    device.fans.forEach((f) => { f.status = 'ok'; f.rpm = 6000; });
    device.ports.forEach((p) => { p.status = 'up'; p.error = null; });
  }
  for (const fault of rack.faults) {
    const device = findDevice(rack, fault.deviceId);
    const port = fault.portId ? findPort(device, fault.portId) : null;
    switch (fault.type) {
      case 'port_down':
        port.status = 'down';
        port.error = 'link_down';
        break;
      case 'sfp_failure':
        port.status = 'down';
        port.error = 'sfp_rx_los';
        break;
      case 'fan_failure':
        device.fans[0].status = 'failed';
        device.fans[0].rpm = 0;
        break;
      case 'high_traffic':
        port.error = 'utilization_high';
        break;
      // 'overheat' se refleja en tick() sobre la temperatura.
    }
  }
}

/** Avanza la simulación un intervalo (tráfico y temperatura). */
export function tick(rack) {
  for (const device of rack.devices) {
    const hot = rack.faults.some(
      (f) => f.deviceId === device.id && (f.type === 'overheat' || f.type === 'fan_failure'),
    );
    const target = hot ? 78 : 41;
    device.tempC = round(device.tempC + (target - device.tempC) * 0.15 + rand(-0.4, 0.4));

    for (const port of device.ports) {
      if (port.status === 'down') {
        port.rxMbps = 0;
        port.txMbps = 0;
        continue;
      }
      const saturated = port.error === 'utilization_high';
      const max = saturated ? port.speedMbps * 0.98 : port.speedMbps * 0.35;
      const min = saturated ? port.speedMbps * 0.9 : 0;
      port.rxMbps = round(rand(min, max));
      port.txMbps = round(rand(min, max));
    }
  }
  rack.updatedAt = new Date().toISOString();
  return rack;
}

/** Resumen de alarmas legible para el frontend y para la IA. */
export function alarms(rack) {
  const list = [];
  for (const d of rack.devices) {
    if (d.tempC >= 65) list.push({ severity: 'critical', deviceId: d.id, message: `Temperatura alta: ${d.tempC} °C` });
    for (const f of d.fans) {
      if (f.status !== 'ok') list.push({ severity: 'major', deviceId: d.id, message: `Ventilador ${f.id} fallido` });
    }
    for (const p of d.ports) {
      if (p.error === 'link_down') list.push({ severity: 'major', deviceId: d.id, message: `Puerto ${p.id} sin enlace` });
      if (p.error === 'sfp_rx_los') list.push({ severity: 'major', deviceId: d.id, message: `Puerto SFP ${p.id}: pérdida de señal (RX LOS)` });
      if (p.error === 'utilization_high') list.push({ severity: 'minor', deviceId: d.id, message: `Puerto ${p.id} con utilización > 90 %` });
    }
  }
  return list;
}
