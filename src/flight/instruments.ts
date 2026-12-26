import {
  BoxGeometry, CanvasTexture, CircleGeometry, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, SRGBColorSpace,
} from 'three';
import { radians } from './aircraft';
import type { FlightState } from './dynamics';

const width = 1440;
const height = 320;
const metersPerPixel = 1.48 / width;
const radius = 115;
const ink = '#e2e7db';
const dialStart = radians(-139);
const dialArc = radians(278);
const airspeed = [407, 159] as const;
const attitude = [720, 159] as const;
const altitude = [1033, 159] as const;

type Point = readonly [number, number];

function canvasTexture(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const paint = canvas.getContext('2d');
  if (!paint) throw new Error('Could not create the instrument texture');
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return { paint, map };
}

function circle(
  paint: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string | CanvasGradient,
): void {
  paint.fillStyle = color;
  paint.beginPath();
  paint.arc(x, y, radius, 0, 2 * Math.PI);
  paint.fill();
}

function stroke(paint: CanvasRenderingContext2D, x: number, y: number, toX: number, toY: number): void {
  paint.beginPath();
  paint.moveTo(x, y);
  paint.lineTo(toX, toY);
  paint.stroke();
}

function screw(paint: CanvasRenderingContext2D, x: number, y: number): void {
  circle(paint, x, y + 1.4, 7, '#0d1918');
  circle(paint, x, y, 5.5, '#81918b');
  paint.strokeStyle = '#2c3a34';
  paint.lineWidth = 1.8;
  stroke(paint, x - 3, y + 1.5, x + 3, y - 1.5);
}

function bezel(paint: CanvasRenderingContext2D, [x, y]: Point): void {
  for (const dx of [-101, 101]) {
    for (const dy of [-101, 101]) screw(paint, x + dx, y + dy);
  }
  const rim = paint.createLinearGradient(x - 40, y - radius, x + 40, y + radius);
  rim.addColorStop(0, '#a7b3ac');
  rim.addColorStop(0.18, '#4c5c56');
  rim.addColorStop(0.52, '#1b2724');
  rim.addColorStop(0.84, '#45564e');
  rim.addColorStop(1, '#9ba9a0');
  circle(paint, x + 1, y + 5, radius + 13, '#111c1c');
  circle(paint, x, y, radius + 9, rim);
  circle(paint, x, y, radius + 3, '#101b19');
  const face = paint.createRadialGradient(x - 24, y - 37, 8, x, y, radius);
  face.addColorStop(0, '#24332e');
  face.addColorStop(1, '#101a18');
  circle(paint, x, y, radius, face);
}

function paintDial(
  paint: CanvasRenderingContext2D, center: Point, start: number, arc: number, steps: number, every: number,
  label: string, numbering: (index: number) => string,
): void {
  const [x, y] = center;
  bezel(paint, center);
  paint.font = '650 21px ui-monospace, monospace';
  paint.strokeStyle = ink;
  const fullCircle = arc === 2 * Math.PI;
  for (let i = 0; i < steps + (fullCircle ? 0 : 1); i++) {
    const angle = start + arc * i / steps;
    const sine = Math.sin(angle);
    const cosine = Math.cos(angle);
    const major = i % every === 0;
    const inner = major ? 91 : 99;
    paint.lineWidth = major ? 3.2 : 1.5;
    stroke(paint, x + sine * 107, y - cosine * 107, x + sine * inner, y - cosine * inner);
    if (major) {
      paint.fillStyle = ink;
      paint.fillText(numbering(i), x + sine * 73, y - cosine * 73);
    }
  }
  paint.fillStyle = '#9eb9ad';
  paint.font = '650 15px system-ui';
  paint.fillText(label, x, y + (fullCircle ? 28 : 87));
}

function drawAttitude(paint: CanvasRenderingContext2D, bank: number, pitch: number): void {
  const center = 128;
  paint.save();
  paint.translate(center, center);
  paint.beginPath();
  paint.arc(0, 0, center, 0, 2 * Math.PI);
  paint.clip();

  // The instrument card moves opposite to the airframe. The small airplane
  // symbol is attached to the dial and stays fixed relative to the pilot.
  paint.save();
  paint.rotate(-bank);
  paint.translate(0, pitch * 380);
  const sky = paint.createLinearGradient(0, -180, 0, 0);
  sky.addColorStop(0, '#255071');
  sky.addColorStop(1, '#58a4bd');
  paint.fillStyle = sky;
  paint.fillRect(-320, -320, 640, 320);
  const ground = paint.createLinearGradient(0, 0, 0, 170);
  ground.addColorStop(0, '#a8764c');
  ground.addColorStop(1, '#63442e');
  paint.fillStyle = ground;
  paint.fillRect(-320, 0, 640, 320);
  paint.strokeStyle = '#f9f4db';
  paint.lineWidth = 5;
  stroke(paint, -200, 0, 200, 0);
  paint.lineWidth = 2.5;
  paint.font = '600 15px system-ui';
  paint.textAlign = 'center';
  paint.textBaseline = 'middle';
  paint.fillStyle = '#fff6de';
  for (const degrees of [-15, -10, -5, 5, 10, 15]) {
    const y = -radians(degrees) * 380;
    const half = degrees % 10 === 0 ? 36 : 19;
    stroke(paint, -half, y, half, y);
    if (degrees % 10 === 0) {
      paint.fillText(String(Math.abs(degrees)), -half - 15, y);
      paint.fillText(String(Math.abs(degrees)), half + 15, y);
    }
  }
  paint.restore();

  paint.strokeStyle = '#fcf3d8';
  paint.lineWidth = 3.5;
  for (const degrees of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    paint.save();
    paint.rotate(radians(degrees));
    const long = degrees % 30 === 0;
    stroke(paint, 0, -116, 0, long ? -101 : -109);
    paint.restore();
  }
  paint.save();
  paint.rotate(-bank);
  paint.fillStyle = '#ffdf85';
  paint.beginPath();
  paint.moveTo(0, -99);
  paint.lineTo(-7, -85);
  paint.lineTo(7, -85);
  paint.fill();
  paint.restore();

  paint.beginPath();
  paint.moveTo(-77, 0);
  paint.lineTo(-27, 0);
  paint.lineTo(-19, 9);
  paint.moveTo(77, 0);
  paint.lineTo(27, 0);
  paint.lineTo(19, 9);
  paint.lineWidth = 9;
  paint.strokeStyle = '#222a22';
  paint.stroke();
  paint.lineWidth = 5;
  paint.strokeStyle = '#ffcf66';
  paint.stroke();
  circle(paint, 0, 0, 6, '#222a22');
  circle(paint, 0, 0, 3.7, '#ffcf66');
  paint.restore();
}

export function createInstruments(fascia: Group) {
  const { paint, map } = canvasTexture(width, height);
  const finish = paint.createLinearGradient(0, 0, 0, height);
  finish.addColorStop(0, '#485750');
  finish.addColorStop(0.38, '#30413b');
  finish.addColorStop(1, '#1a2827');
  paint.fillStyle = finish;
  paint.fillRect(0, 0, width, height);
  paint.fillStyle = '#c2d5c614';
  for (let i = 0; i < 6000; i++) {
    paint.fillRect((i * 619 + (i % 29) * 451) % width, (i * 193 + (i % 31) * 83) % height, 1, 1);
  }
  paint.strokeStyle = '#879b8e';
  paint.lineWidth = 1.4;
  paint.strokeRect(12, 13, width - 24, height - 26);
  for (const x of [30, width - 30]) {
    for (const y of [31, height - 31]) screw(paint, x, y);
  }

  for (const x of [156, 1284]) {
    const y = 160;
    circle(paint, x, y + 4, 62, '#101b19');
    circle(paint, x, y, 61, '#71877b');
    circle(paint, x, y, 56, '#12201d');
    paint.save();
    paint.beginPath();
    paint.arc(x, y, 50, 0, 2 * Math.PI);
    paint.clip();
    const vent = paint.createLinearGradient(x - 46, y - 50, x + 47, y + 50);
    vent.addColorStop(0, '#93a298');
    vent.addColorStop(0.39, '#43574d');
    vent.addColorStop(1, '#374741');
    paint.strokeStyle = vent;
    paint.lineWidth = 4;
    for (let bar = y - 49; bar < y + 54; bar += 12) stroke(paint, x - 55, bar, x + 55, bar);
    paint.restore();
  }

  paint.textAlign = 'center';
  paint.textBaseline = 'middle';
  paintDial(paint, airspeed, dialStart, dialArc, 32, 8, 'KNOTS', i => String(i * 5));
  bezel(paint, attitude);
  paintDial(paint, altitude, 0, 2 * Math.PI, 50, 5, '×100 M', i => String(i / 5));
  paint.fillText('AGL', altitude[0], altitude[1] + 48);

  const plate = new Mesh(
    new PlaneGeometry(width * metersPerPixel, height * metersPerPixel),
    new MeshStandardMaterial({ map, roughness: 0.82 }),
  );
  plate.position.z = 0.066;
  fascia.add(plate);

  function mount(object: Group | Mesh, [x, y]: Point, z: number): void {
    object.position.set((x - width / 2) * metersPerPixel, (height / 2 - y) * metersPerPixel, z);
    fascia.add(object);
  }

  const yellow = new MeshBasicMaterial({ color: 0xffd98c });
  const white = new MeshBasicMaterial({ color: 0xecf0db });
  const graphite = new MeshBasicMaterial({ color: 0x35483e });
  function makeNeedle(center: Point, tip: number, thickness: number, z: number, material: MeshBasicMaterial) {
    const needle = new Group();
    const pointer = new Mesh(new BoxGeometry(thickness, tip + 0.018, 0.002), material);
    pointer.position.y = (tip - 0.018) / 2;
    const cap = new Mesh(new CircleGeometry(0.008, 20), graphite);
    cap.position.z = 0.0015;
    needle.add(pointer, cap);
    mount(needle, center, z);
    return needle;
  }
  const speedNeedle = makeNeedle(airspeed, 0.100, 0.004, 0.070, yellow);
  const kilometerNeedle = makeNeedle(altitude, 0.055, 0.007, 0.070, white);
  const hundredMeterNeedle = makeNeedle(altitude, 0.099, 0.0037, 0.073, yellow);

  const horizon = canvasTexture(256, 256);
  const globe = new Mesh(new CircleGeometry(radius * metersPerPixel, 48), new MeshBasicMaterial({ map: horizon.map }));
  mount(globe, attitude, 0.069);

  let lastBank = Infinity;
  let lastPitch = Infinity;
  return (state: FlightState, speedKnots: number, height: number) => {
    speedNeedle.rotation.z = -(dialStart + dialArc * Math.min(speedKnots / 160, 1));
    kilometerNeedle.rotation.z = -2 * Math.PI * (height % 10000) / 10000;
    hundredMeterNeedle.rotation.z = -2 * Math.PI * (height % 1000) / 1000;
    if (Math.abs(lastBank - state.bank) >= radians(0.05) || Math.abs(lastPitch - state.pitch) >= radians(0.05)) {
      drawAttitude(horizon.paint, state.bank, state.pitch);
      horizon.map.needsUpdate = true;
      lastBank = state.bank;
      lastPitch = state.pitch;
    }
  };
}
