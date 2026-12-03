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
      uiScanning: 'yes',
      uiLoading: 'yes',
    });
    const { renderer, scene } = this.mindar;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1.3));
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(0, 1, 2);
    scene.add(key);

    const anchor = this.mindar.addAnchor(0);
    // El ancho del marcador equivale a 1 unidad; el rack mide ~1 de ancho.
    this.rack.group.scale.setScalar(0.9);
    if (placement === 'table') {
      this.rack.group.rotation.set(Math.PI / 2, 0, 0);
      this.rack.group.position.set(0, 0, 0);
    } else {
      this.rack.group.rotation.set(0, 0, 0);
      this.rack.group.position.set(0, -0.45, 0);
    }
    anchor.group.add(this.rack.group);
    anchor.onTargetFound = () => this.onStatus('Marcador detectado');
    anchor.onTargetLost = () => this.onStatus('Apunta la cámara al marcador');

    await this.mindar.start();
    renderer.domElement.addEventListener('pointerup', this.onTap);
    renderer.setAnimationLoop(() => {
      this.rack.update(this.clock.getElapsedTime());
      renderer.render(this.mindar.scene, this.mindar.camera);
    });
    this.onStatus('Apunta la cámara al marcador');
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
