import {
  Color, DirectionalLight, Fog, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createMap, type MapSample } from './map';
import './style.css';

const viewport = document.querySelector<HTMLDivElement>('#viewport')!;
const status = document.querySelector<HTMLParagraphElement>('#status')!;
const views = document.querySelector<HTMLElement>('#views')!;
const buttons = Array.from(views.querySelectorAll('button'));

const presets: readonly {
  eye: readonly [number, number, number];
  focus: readonly [number, number, number];
}[] = [
  { eye: [-1420, 485, -750], focus: [-160, 150, -360] },
  { eye: [-230, 930, 1520], focus: [50, 105, -155] },
];

async function start(): Promise<void> {
  const response = await fetch(`${import.meta.env.BASE_URL}maps/shanghai-sample.json`);
  if (!response.ok) throw new Error(`Map sample request failed (${response.status}).`);
  const sample: MapSample = await response.json();

  const scene = new Scene();
  scene.background = new Color(0xc0d3d6);
  scene.fog = new Fog(0xc0d3d6, 1500, 4900);
  const camera = new PerspectiveCamera(49, 1, 5, 9500);
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.minDistance = 210;
  controls.maxDistance = 3900;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.enablePan = false;
  const sky = new HemisphereLight(0xe8f2ff, 0xa69376, 2.05);
  const sun = new DirectionalLight(0xffe3c5, 2.0);
  sun.position.set(-600, 920, -580);
  scene.add(sky, sun, createMap(sample));

  const render = () => renderer.render(scene, camera);
  const resize = () => {
    camera.aspect = viewport.clientWidth / viewport.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(viewport.clientWidth, viewport.clientHeight);
    render();
  };
  function setView(index: number): void {
    const preset = presets[index];
    if (!preset) return;
    camera.position.set(...preset.eye);
    controls.target.set(...preset.focus);
    controls.update();
    for (const [buttonIndex, button] of buttons.entries()) {
      button.setAttribute('aria-pressed', String(index === buttonIndex));
    }
  }

  viewport.append(renderer.domElement);
  setView(0);
  resize();
  controls.addEventListener('change', render);
  window.addEventListener('resize', resize);
  for (const button of buttons) {
    button.addEventListener('click', () => setView(Number(button.dataset.view)));
  }
  status.hidden = true;
  views.hidden = false;
}

start().catch((error: unknown) => {
  console.error(error);
  status.textContent = '无法加载场景。请通过本地服务打开，并确认浏览器支持 WebGL 2。';
});
