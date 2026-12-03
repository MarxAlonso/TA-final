// Modo AR por marcador con MindAR: no requiere ARCore, solo cámara.
// MindAR (con TensorFlow.js) se carga bajo demanda para no penalizar el modo 3D.
import * as THREE from 'three';
import { Rack, pick } from './rack';

export const MARKER_URL = '/targets/rack-marker.mind';

/**
 * Orientación del rack respecto al marcador.
 * - 'table' : marcador impreso sobre la mesa → el rack se levanta "de pie" sobre él.
 * - 'screen': marcador en una pantalla o pared (vertical) → el rack se ve de frente.
 */
export type MarkerPlacement = 'table' | 'screen';

export class ARView {
  private mindar: any;
  private clock = new THREE.Clock();
  private onTap = (e: PointerEvent) => {
    const obj = pick(e, this.mindar.renderer.domElement, this.mindar.camera, this.rack.pickables);
    if (obj) this.onPick(obj);
  };

  constructor(
    private container: HTMLElement,
    private rack: Rack,
    private onPick: (obj: THREE.Object3D) => void,
    private onStatus: (msg: string) => void,
  ) {}

  static async markerAvailable(): Promise<boolean> {
    try {
      const res = await fetch(MARKER_URL, { method: 'HEAD' });
      return res.ok && !res.headers.get('content-type')?.includes('text/html');
    } catch {
      return false;
    }
  }

  async start(placement: MarkerPlacement = 'table') {
    this.onStatus('Cargando motor AR…');
    const { MindARThree } = await import('mind-ar/dist/mindar-image-three.prod.js');
    this.mindar = new MindARThree({
      container: this.container,
      imageTargetSrc: MARKER_URL,
      uiScanning: 'no', // el recuadro de MindAR se sale del área de la cámara; usamos nuestro indicador
      uiLoading: 'yes',
    });
    const { renderer, scene } = this.mindar;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1.3));
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(0, 1, 2);
    scene.add(key);

    const anchor = this.mindar.addAnchor(0);
    // El ancho del marcador equivale a 1 unidad y el rack mide ~1 de ancho y ~1 de alto.
    // Se escala a la mitad para que quepa en pantalla dejando ver la cámara alrededor.
    const s = 0.5;
    this.rack.group.scale.setScalar(s);
    if (placement === 'table') {
      this.rack.group.rotation.set(Math.PI / 2, 0, 0);
      this.rack.group.position.set(0, 0, 0);
    } else {
      this.rack.group.rotation.set(0, 0, 0);
      this.rack.group.position.set(0, -0.52 * s, 0.05); // centrado sobre el marcador
    }
    anchor.group.add(this.rack.group);

    // Indicador sobre la cámara (también sirve como señal fiable para las pruebas automatizadas).
    const hint = document.createElement('div');
    hint.className = 'ar-hint';
    // Recuadro de escaneo propio (el de MindAR se salía del área de la cámara).
    const frame = document.createElement('div');
    frame.className = 'scan-frame';
    frame.innerHTML = '<i></i><i></i><i></i><i></i><span class="scan-line"></span>';
    this.container.appendChild(frame);
    const setHint = (found: boolean) => {
      frame.classList.toggle('hidden', found);
      hint.dataset.state = found ? 'found' : 'searching';
      hint.textContent = found ? 'Marcador detectado ✓' : 'Apunta a la imagen del marcador (no a la pared)';
      this.onStatus(found ? 'Marcador detectado' : 'Buscando el marcador…');
    };
    this.container.appendChild(hint);
    setHint(false);
    anchor.onTargetFound = () => setHint(true);
    anchor.onTargetLost = () => setHint(false);

    await this.mindar.start();
    renderer.domElement.addEventListener('pointerup', this.onTap);
    renderer.setAnimationLoop(() => {
      this.rack.update(this.clock.getElapsedTime());
      renderer.render(this.mindar.scene, this.mindar.camera);
    });
  }

  stop() {
    if (!this.mindar) return;
    this.mindar.renderer.setAnimationLoop(null);
    this.mindar.renderer.domElement.removeEventListener('pointerup', this.onTap);
    this.mindar.stop();
    this.rack.group.removeFromParent();
    this.container.innerHTML = '';
    this.mindar = undefined;
  }
}
