// Modo 3D (sin AR): funciona en cualquier dispositivo, también en PC. Sirve de respaldo para la demo.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Rack, pick } from './rack';

export class Viewer3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private clock = new THREE.Clock();
  private running = false;

  constructor(
    private container: HTMLElement,
    private rack: Rack,
    private onPick: (obj: THREE.Object3D) => void,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new THREE.Color(0x0b0e13);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1.2));
    const key = new THREE.DirectionalLight(0xffffff, 1.4);
    key.position.set(1.5, 2, 2);
    this.scene.add(key);

    const floor = new THREE.GridHelper(4, 20, 0x1f2a38, 0x141b24);
    this.scene.add(floor);

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.01, 50);
    this.camera.position.set(0.9, 0.9, 1.9);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 0.5, 0);
    this.controls.enableDamping = true;
    this.controls.minDistance = 0.4;
    this.controls.maxDistance = 4;

    // Distinguir "tocar" de "arrastrar para rotar".
    let down = { x: 0, y: 0 };
    this.renderer.domElement.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    this.renderer.domElement.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      const obj = pick(e, this.renderer.domElement, this.camera, this.rack.pickables);
      if (obj) this.onPick(obj);
    });
    window.addEventListener('resize', () => this.resize());
  }

  start() {
    this.scene.add(this.rack.group);
    this.rack.group.rotation.set(0, 0, 0);
    this.rack.group.scale.setScalar(1);
    this.rack.group.position.set(0, 0, 0);
    this.container.appendChild(this.renderer.domElement);
    this.resize();
    this.running = true;
    this.renderer.setAnimationLoop(() => {
      this.controls.update();
      this.rack.update(this.clock.getElapsedTime());
      this.renderer.render(this.scene, this.camera);
    });
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    this.renderer.setAnimationLoop(null);
    this.renderer.domElement.remove();
    this.scene.remove(this.rack.group);
  }

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
}
