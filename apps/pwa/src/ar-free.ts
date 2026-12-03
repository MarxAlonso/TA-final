// Modo "AR libre": sin marcador. La cámara trasera se muestra de fondo y el rack flota delante.
// Con el giroscopio (DeviceOrientation, 3 grados de libertad) el rack queda "fijo en el espacio"
// al mover el celular. Sin giroscopio (PC), el rack queda frente a la cámara.
// Gestos: arrastrar = girar el rack · pellizcar / rueda = acercar · tocar = seleccionar.
import * as THREE from 'three';
import { Rack, pick } from './rack';

type OrientationEventCtor = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<'granted' | 'denied'>;
};

/** En iOS el permiso del giroscopio debe pedirse dentro de un gesto del usuario (clic). */
export async function requestMotionPermission(): Promise<boolean> {
  const Ctor = (window as unknown as { DeviceOrientationEvent?: OrientationEventCtor }).DeviceOrientationEvent;
  if (!Ctor?.requestPermission) return true;
  try {
    return (await Ctor.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

export class FreeARView {
  private video?: HTMLVideoElement;
  private stream?: MediaStream;
  private renderer?: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(60, 1, 0.01, 50);
  private holder = new THREE.Group(); // gira/escala con gestos; contiene el rack
  private clock = new THREE.Clock();
  private hint?: HTMLElement;
  private recenterBtn?: HTMLButtonElement;

  private orientation: { alpha: number; beta: number; gamma: number } | null = null;
  private alphaOffset = 0;
  private needsRecenter = true;
  private pointers = new Map<number, { x: number; y: number }>();
  private down = { x: 0, y: 0 };
  private pinchStart = 0;
  private scaleStart = 1;

  constructor(
    private container: HTMLElement,
    private rack: Rack,
    private onPick: (obj: THREE.Object3D) => void,
    private onStatus: (msg: string) => void,
  ) {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1.3));
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(1, 2, 1);
    this.scene.add(key);
    this.scene.add(this.holder);
    this.holder.position.set(0, 0, -2.3); // ~2,3 m delante de la cámara
  }

  async start() {
    this.onStatus('Abriendo cámara…');
    this.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });

    this.video = document.createElement('video');
    Object.assign(this.video, { srcObject: this.stream, muted: true, playsInline: true, autoplay: true });
    this.video.setAttribute('playsinline', '');
    this.video.className = 'free-ar-video';
    this.container.appendChild(this.video);
    await this.video.play();

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.className = 'free-ar-canvas';
    this.container.appendChild(this.renderer.domElement);

    // Rack centrado en el holder (el rack mide ~1 x 1,05 con origen en la base).
    this.rack.group.removeFromParent();
    this.rack.group.rotation.set(0, 0, 0);
    this.rack.group.scale.setScalar(1);
    this.rack.group.position.set(0, -0.52, 0);
    this.holder.add(this.rack.group);
    this.holder.rotation.set(0, -0.35, 0); // ligeramente girado para que se vea en 3D
    this.holder.scale.setScalar(1);

    this.hint = document.createElement('div');
    this.hint.className = 'ar-hint';
    this.hint.dataset.state = 'found';
    this.container.appendChild(this.hint);

    this.recenterBtn = document.createElement('button');
    this.recenterBtn.className = 'secondary recenter-btn';
    this.recenterBtn.textContent = '⟳ Recentrar';
    this.recenterBtn.addEventListener('click', () => (this.needsRecenter = true));
    this.container.appendChild(this.recenterBtn);

    window.addEventListener('deviceorientation', this.onOrientation);
    window.addEventListener('resize', this.resize);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('wheel', this.onWheel, { passive: false });

    this.resize();
    this.updateHint();
    this.onStatus('AR libre: rack sobre la cámara');
    this.renderer.setAnimationLoop(() => this.frame());
  }

  stop() {
    window.removeEventListener('deviceorientation', this.onOrientation);
    window.removeEventListener('resize', this.resize);
    this.renderer?.setAnimationLoop(null);
    this.renderer?.dispose();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.rack.group.removeFromParent();
    for (const el of [this.video, this.renderer?.domElement, this.hint, this.recenterBtn]) el?.remove();
    this.video = this.renderer = this.stream = this.hint = this.recenterBtn = undefined;
    this.orientation = null;
    this.needsRecenter = true;
    this.pointers.clear();
  }

  // ---------- Giroscopio ----------
  private onOrientation = (e: DeviceOrientationEvent) => {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    const first = !this.orientation;
    this.orientation = { alpha: e.alpha, beta: e.beta, gamma: e.gamma };
    if (first) this.updateHint();
  };

  private updateHint() {
    if (!this.hint) return;
    this.hint.textContent = this.orientation
      ? 'Mueve el celular para mirar · arrastra para girar · pellizca para acercar'
      : 'Arrastra para girar · pellizca para acercar';
  }

  private applyOrientation() {
    if (!this.orientation) return;
    const deg = THREE.MathUtils.DEG2RAD;
    const { alpha, beta, gamma } = this.orientation;
    if (this.needsRecenter) {
      // El rumbo actual pasa a ser "de frente al rack".
      this.alphaOffset = -alpha * deg;
      this.needsRecenter = false;
    }
    const screenAngle = ((screen.orientation?.angle ?? 0) as number) * deg;
    // Conversión estándar de DeviceOrientation (Z-X'-Y'') a cuaternión de la cámara.
    const euler = new THREE.Euler(beta * deg, alpha * deg + this.alphaOffset, -gamma * deg, 'YXZ');
    const q = new THREE.Quaternion().setFromEuler(euler);
    q.multiply(new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5))); // cámara mira por detrás del dispositivo
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -screenAngle));
    this.camera.quaternion.slerp(q, 0.35); // suavizado para reducir el temblor
  }

  // ---------- Gestos ----------
  private onPointerDown = (e: PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) this.down = { x: e.clientX, y: e.clientY };
    if (this.pointers.size === 2) {
      this.pinchStart = this.pinchDistance();
      this.scaleStart = this.holder.scale.x;
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    const prev = this.pointers.get(e.pointerId);
    if (!prev) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pointers.size === 1) {
      this.holder.rotation.y += (e.clientX - prev.x) * 0.01;
    } else if (this.pointers.size === 2 && this.pinchStart > 0) {
      this.setScale(this.scaleStart * (this.pinchDistance() / this.pinchStart));
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const wasSingle = this.pointers.size === 1;
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinchStart = 0;
    if (wasSingle && Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) < 8 && this.renderer) {
      const obj = pick(e, this.renderer.domElement, this.camera, this.rack.pickables);
      if (obj) this.onPick(obj);
    }
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.setScale(this.holder.scale.x * (e.deltaY < 0 ? 1.1 : 0.9));
  };

  private pinchDistance() {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private setScale(v: number) {
    this.holder.scale.setScalar(THREE.MathUtils.clamp(v, 0.4, 3));
  }

  // ---------- Render ----------
  private resize = () => {
    if (!this.renderer) return;
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private frame() {
    this.applyOrientation();
    this.rack.update(this.clock.getElapsedTime());
    this.renderer!.render(this.scene, this.camera);
  }
}
