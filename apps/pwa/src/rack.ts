// Rack de comunicaciones 3D generado por código.
// Es un marcador de posición hasta tener los modelos de Blender (GLB): los nombres de los
// objetos ("sw-core-01:port:7", "rt-edge-01:fan:1", ...) son el contrato que deben respetar.
import * as THREE from 'three';
import type { Telemetry } from './api';

const U = 0.09; // alto de una unidad de rack
const WIDTH = 1.0;
const DEPTH = 0.6;

const COLORS = {
  frame: 0x1b1f27,
  chassis: 0x2b313c,
  face: 0x161a21,
  port: 0x0b0d10,
  sfp: 0x3a4252,
  ledUp: 0x22e06b,
  ledWarn: 0xffb020,
  ledOff: 0x30343b,
  highlight: 0x2fa8ff,
};

const CORD_COLORS = [0x2f7bff, 0xffd43b, 0xff6b6b, 0x51cf66];

interface PortMeshes {
  port: THREE.Mesh;
  led: THREE.Mesh;
}

export class Rack {
  readonly group = new THREE.Group();
  /** Objetos que el usuario puede tocar (raycasting). */
  readonly pickables: THREE.Object3D[] = [];
  private ports = new Map<string, PortMeshes>();
  private fans = new Map<string, THREE.Mesh>();
  private chassis = new Map<string, THREE.Mesh>();
  private highlighted: THREE.Object3D[] = [];
  private blinking: THREE.Mesh[] = [];
  private failedFans = new Set<string>();
  private hotDevices = new Set<string>();

  constructor() {
    this.buildFrame();
    let y = 0.62;
    y = this.addPatchPanel('pp-01', y);
    y = this.addCableManager(y);
    y = this.addDevice('sw-core-01', y, 24, 4, false);
    y = this.addCableManager(y);
    y = this.addDevice('rt-edge-01', y, 4, 2, true);
    this.addUps('ups-01', y - U * 0.4);
    this.addPatchCords();
  }

  private mat(color: number, emissive = 0x000000) {
    return new THREE.MeshStandardMaterial({ color, emissive, roughness: 0.6, metalness: 0.3 });
  }

  private buildFrame() {
    const postGeo = new THREE.BoxGeometry(0.04, 1.05, 0.04);
    for (const x of [-WIDTH / 2 - 0.02, WIDTH / 2 + 0.02]) {
      for (const z of [DEPTH / 2, -DEPTH / 2]) {
        const post = new THREE.Mesh(postGeo, this.mat(COLORS.frame));
        post.position.set(x, 0.5, z);
        this.group.add(post);
      }
    }
    const topGeo = new THREE.BoxGeometry(WIDTH + 0.1, 0.03, DEPTH + 0.04);
    for (const y of [0, 1.03]) {
      const bar = new THREE.Mesh(topGeo, this.mat(COLORS.frame));
      bar.position.set(0, y, 0);
      this.group.add(bar);
    }
  }

  private addChassis(id: string, y: number, units: number) {
    const h = U * units * 0.92;
    const body = new THREE.Mesh(new THREE.BoxGeometry(WIDTH, h, DEPTH * 0.85), this.mat(COLORS.chassis));
    body.position.set(0, y - h / 2, 0);
    body.name = id;
    this.group.add(body);
    this.pickables.push(body);
    this.chassis.set(id, body);

    const face = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH * 0.98, h * 0.9), this.mat(COLORS.face));
    face.position.set(0, y - h / 2, (DEPTH * 0.85) / 2 + 0.001);
    face.name = id;
    this.group.add(face);
    this.pickables.push(face);
    return { h, frontZ: (DEPTH * 0.85) / 2 + 0.002 };
  }

  private addPorts(id: string, y: number, frontZ: number, count: number, startIndex: number, kind: 'rj45' | 'sfp', x0: number) {
    const rows = kind === 'rj45' && count > 6 ? 2 : 1;
    const pw = kind === 'sfp' ? 0.045 : 0.03;
    const gap = kind === 'sfp' ? 0.012 : 0.006;
    for (let i = 0; i < count; i++) {
      const row = rows === 2 ? i % 2 : 0; // numeración tipo switch: impares arriba
      const col = rows === 2 ? Math.floor(i / 2) : i;
      const n = startIndex + i;
      const px = x0 + col * (pw + gap);
      const py = y + (rows === 2 ? (row === 0 ? 0.017 : -0.017) : 0);

      const port = new THREE.Mesh(
        new THREE.BoxGeometry(pw, 0.024, 0.01),
        this.mat(kind === 'sfp' ? COLORS.sfp : COLORS.port),
      );
      port.position.set(px, py, frontZ);
      port.name = `${id}:port:${n}`;
      port.userData = { deviceId: id, portId: n, kind };
      this.group.add(port);
      this.pickables.push(port);

      const led = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.005, 0.004), this.mat(COLORS.ledUp, COLORS.ledUp));
      led.position.set(px + pw / 2 - 0.006, py + 0.016 * (row === 1 ? -1 : 1), frontZ + 0.004);
      led.name = `${id}:led:${n}`;
      this.group.add(led);

      this.ports.set(`${id}:${n}`, { port, led });
    }
  }

  private addPatchPanel(id: string, top: number) {
    const { frontZ } = this.addChassis(id, top, 1);
    this.addPorts(id, top - U * 0.46, frontZ, 24, 1, 'rj45', -0.42);
    // el patch panel no tiene LEDs activos: se ocultan
    for (let n = 1; n <= 24; n++) this.ports.get(`${id}:${n}`)!.led.visible = false;
    return top - U * 1.1;
  }

  private addCableManager(top: number) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(WIDTH, U * 0.6, 0.05), this.mat(COLORS.frame));
    bar.position.set(0, top - U * 0.3, (DEPTH * 0.85) / 2 + 0.02);
    this.group.add(bar);
    return top - U * 0.75;
  }

  private addDevice(id: string, top: number, rj45: number, sfp: number, withFan: boolean) {
    const units = withFan ? 1.4 : 1;
    const { frontZ } = this.addChassis(id, top, units);
    const cy = top - (U * units * 0.92) / 2;
    this.addPorts(id, cy, frontZ, rj45, 1, 'rj45', -0.42);
    const sfpX = rj45 > 6 ? 0.04 + 0.03 : -0.25;
    this.addPorts(id, cy, frontZ, sfp, rj45 + 1, 'sfp', sfpX);

    if (withFan) {
      const fan = new THREE.Mesh(
        new THREE.CylinderGeometry(0.045, 0.045, 0.01, 6),
        this.mat(0x5b6475),
      );
      fan.rotation.x = Math.PI / 2;
      fan.position.set(0.38, cy, frontZ + 0.006);
      fan.name = `${id}:fan:1`;
      this.group.add(fan);
      this.pickables.push(fan);
      this.fans.set(`${id}:1`, fan);
    }
    return top - U * units - U * 0.1;
  }

  private addUps(id: string, top: number) {
    const { frontZ } = this.addChassis(id, top, 2);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.05), this.mat(0x0d3b26, 0x0f5c37));
    screen.position.set(-0.3, top - U * 0.9, frontZ + 0.001);
    this.group.add(screen);
  }

  private addPatchCords() {
    // Cables del switch (puertos 1-12) al patch panel (puertos 1-12).
    for (let n = 1; n <= 12; n++) {
      const from = this.ports.get(`sw-core-01:${n}`)!.port.position;
      const to = this.ports.get(`pp-01:${n}`)!.port.position;
      const curve = new THREE.CatmullRomCurve3([
        from.clone().add(new THREE.Vector3(0, 0, 0.01)),
        from.clone().add(new THREE.Vector3(0, 0.03, 0.08)),
        to.clone().add(new THREE.Vector3(0, -0.03, 0.08)),
        to.clone().add(new THREE.Vector3(0, 0, 0.01)),
      ]);
      const cord = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 16, 0.004, 6, false),
        this.mat(CORD_COLORS[n % CORD_COLORS.length]),
      );
      cord.name = `cord:${n}`;
      this.group.add(cord);
    }
  }

  /** Aplica la telemetría del gemelo digital al modelo 3D. */
  applyTelemetry(t: Telemetry) {
    this.blinking = [];
    this.failedFans.clear();
    this.hotDevices.clear();
    for (const d of t.devices) {
      for (const p of d.ports) {
        const meshes = this.ports.get(`${d.id}:${p.id}`);
        if (!meshes) continue;
        const m = meshes.led.material as THREE.MeshStandardMaterial;
        if (p.status === 'down') {
          m.color.setHex(COLORS.ledOff);
          m.emissive.setHex(0x000000);
        } else if (p.error === 'utilization_high') {
          m.color.setHex(COLORS.ledWarn);
          m.emissive.setHex(COLORS.ledWarn);
          this.blinking.push(meshes.led);
        } else {
          m.color.setHex(COLORS.ledUp);
          m.emissive.setHex(COLORS.ledUp);
        }
      }
      d.fans.forEach((f) => {
        if (f.status !== 'ok') this.failedFans.add(`${d.id}:${f.id}`);
      });
      if (d.tempC >= 65) this.hotDevices.add(d.id);
    }
    for (const [key, fan] of this.fans) {
      (fan.material as THREE.MeshStandardMaterial).color.setHex(this.failedFans.has(key) ? 0xd9480f : 0x5b6475);
    }
  }

  /** Resalta el elemento objetivo del paso actual. */
  highlight(target?: string) {
    for (const o of this.highlighted) {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      m.emissive.setHex(o.userData.baseEmissive ?? 0);
      m.emissiveIntensity = 1;
    }
    this.highlighted = [];
    if (!target) return;
    const parts = target.split(':');
    let obj: THREE.Object3D | undefined;
    if (parts.length === 1) obj = this.chassis.get(parts[0]);
    else obj = this.group.getObjectByName(target);
    if (!obj) return;
    const mat = (obj as THREE.Mesh).material as THREE.MeshStandardMaterial;
    obj.userData.baseEmissive = mat.emissive.getHex();
    this.highlighted.push(obj);
  }

  /** Animación por cuadro: parpadeos, ventiladores y resaltado. */
  update(time: number) {
    const on = Math.sin(time * 10) > 0;
    for (const led of this.blinking) led.visible = on;
    for (const [key, fan] of this.fans) {
      if (!this.failedFans.has(key)) fan.rotation.y += 0.4;
    }
    for (const [id, body] of this.chassis) {
      const m = body.material as THREE.MeshStandardMaterial;
      if (this.highlighted.includes(body)) continue;
      m.emissive.setHex(this.hotDevices.has(id) ? 0x5a0d0d : 0x000000);
      m.emissiveIntensity = this.hotDevices.has(id) ? 0.6 + 0.4 * Math.sin(time * 4) : 1;
    }
    const pulse = 0.5 + 0.5 * Math.sin(time * 6);
    for (const o of this.highlighted) {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      m.emissive.setHex(COLORS.highlight);
      m.emissiveIntensity = 0.3 + pulse * 0.9;
    }
  }
}

/** Devuelve el nombre del objeto tocado (o undefined). */
export function pick(
  event: { clientX: number; clientY: number },
  element: HTMLElement,
  camera: THREE.Camera,
  objects: THREE.Object3D[],
): THREE.Object3D | undefined {
  const rect = element.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  // se prioriza el objeto más específico (puerto/ventilador sobre el chasis)
  const hits = ray.intersectObjects(objects, false);
  const specific = hits.find((h) => h.object.name.includes(':'));
  return (specific ?? hits[0])?.object;
}
