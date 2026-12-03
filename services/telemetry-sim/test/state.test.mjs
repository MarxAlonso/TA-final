import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRack, injectFault, clearFaults, tick, alarms } from '../src/state.mjs';

test('el rack inicia sin fallas y con todos los puertos arriba', () => {
  const rack = createRack();
  assert.equal(rack.faults.length, 0);
  assert.ok(rack.devices.every((d) => d.ports.every((p) => p.status === 'up')));
});

test('port_down baja el puerto y genera alarma', () => {
  const rack = createRack();
  injectFault(rack, { type: 'port_down', deviceId: 'sw-core-01', portId: 7 });
  tick(rack);
  const port = rack.devices[0].ports.find((p) => p.id === 7);
  assert.equal(port.status, 'down');
  assert.equal(port.rxMbps, 0);
  assert.ok(alarms(rack).some((a) => a.message.includes('Puerto 7')));
});

test('sfp_failure solo aplica a puertos SFP', () => {
  const rack = createRack();
  assert.throws(() => injectFault(rack, { type: 'sfp_failure', deviceId: 'sw-core-01', portId: 3 }));
  injectFault(rack, { type: 'sfp_failure', deviceId: 'sw-core-01', portId: 25 });
  assert.equal(rack.devices[0].ports.find((p) => p.id === 25).error, 'sfp_rx_los');
});

test('overheat sube la temperatura y clearFaults la normaliza', () => {
  const rack = createRack();
  injectFault(rack, { type: 'overheat', deviceId: 'rt-edge-01' });
  for (let i = 0; i < 40; i++) tick(rack);
  assert.ok(rack.devices[1].tempC > 65);
  clearFaults(rack);
  for (let i = 0; i < 40; i++) tick(rack);
  assert.ok(rack.devices[1].tempC < 50);
});

test('tipo de falla inválido lanza error', () => {
  const rack = createRack();
  assert.throws(() => injectFault(rack, { type: 'meteorito', deviceId: 'sw-core-01' }));
});
