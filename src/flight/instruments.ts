import {
  BoxGeometry, CanvasTexture, CircleGeometry, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, SRGBColorSpace,
} from 'three';
import { radians } from './aircraft';
import type { FlightState } from './dynamics';

const width = 1024;
const height = 392;
const meterPerPixel = 1.48 / width;
const radius = 76;
const ink = '#e0e7db';
const start = radians(-135);
const end = radians(135);

type Point = readonly [number, number];
type Scale = {
  center: Point;
  label: string;
  min: number;
  max: number;
  divisions: number;
  majorEvery: number;
  from?: number;
  to?: number;
};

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

function circle(paint: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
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

function bezel(paint: CanvasRenderingContext2D, [x, y]: Point): void {
  circle(paint, x + 1, y + 4, radius + 9, '#0d1818');
  circle(paint, x, y, radius + 7, '#84948e');
  circle(paint, x, y + 1, radius + 5, '#263431');
  circle(paint, x, y, radius + 1, '#0f1919');
  circle(paint, x, y, radius - 3, '#172322');
}

function scaleAngle(scale: Scale, value: number): number {
  const amount = Math.min(1, Math.max(0, (value - scale.min) / (scale.max - scale.min)));
  const from = scale.from ?? start;
  return from + ((scale.to ?? end) - from) * amount;
}

function paintScale(paint: CanvasRenderingContext2D, scale: Scale): void {
  const { center: [x, y], min, max, divisions, majorEvery, label } = scale;
  bezel(paint, scale.center);
  paint.font = '600 16px system-ui';
  paint.strokeStyle = ink;
  for (let i = 0; i <= divisions; i++) {
    const value = min + (max - min) * i / divisions;
    const angle = scaleAngle(scale, value);
    const sine = Math.sin(angle);
    const cosine = Math.cos(angle);
    const major = i % majorEvery === 0;
    const inner = major ? 58 : 65;
    paint.lineWidth = major ? 2.5 : 1.2;
    stroke(paint, x + sine * 69, y - cosine * 69, x + sine * inner, y - cosine * inner);
    if (major) {
      paint.fillStyle = ink;
      paint.fillText(String(value), x + sine * 47, y - cosine * 47);
    }
  }
  paint.fillStyle = '#a9bcb4';
  paint.font = '650 12px system-ui';
  paint.fillText(label, x, y + 57);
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
  paint.fillStyle = '#398db2';
  paint.fillRect(-320, -320, 640, 320);
  paint.fillStyle = '#9a6341';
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
  const airspeed: Scale = { center: [307, 103], label: 'KNOTS', min: 0, max: 160, divisions: 16, majorEvery: 4 };
  const attitude = [512, 103] as const;
  const altitude: Scale = { center: [717, 103], label: 'M AGL', min: 0, max: 2000, divisions: 20, majorEvery: 5 };
  const turn = [307, 283] as const;
  const compass = [512, 283] as const;
  const vertical: Scale = {
    center: [717, 283], label: 'M/S', min: -10, max: 10, divisions: 20, majorEvery: 5,
    from: radians(-240), to: radians(60),
  };

  const { paint, map } = canvasTexture(width, height);
  const finish = paint.createLinearGradient(0, 0, 0, height);
  finish.addColorStop(0, '#3d4a46');
  finish.addColorStop(0.47, '#283734');
  finish.addColorStop(1, '#1c2a29');
  paint.fillStyle = finish;
  paint.fillRect(0, 0, width, height);
  paint.strokeStyle = '#718079';
  paint.lineWidth = 1.5;
  paint.strokeRect(9, 9, width - 18, height - 18);

  for (const x of [24, width - 24]) {
    for (const y of [24, height / 2, height - 24]) {
      circle(paint, x, y + 1, 8, '#162422');
      circle(paint, x, y, 6, '#707b74');
      paint.strokeStyle = '#323c37';
      stroke(paint, x - 4, y + 2, x + 4, y - 2);
    }
  }
  for (const x of [124, 900]) {
    circle(paint, x, 97, 52, '#5b6a62');
    circle(paint, x, 97, 46, '#131f1e');
    paint.save();
    paint.beginPath();
    paint.arc(x, 97, 41, 0, Math.PI * 2);
    paint.clip();
    paint.strokeStyle = '#596961';
    paint.lineWidth = 3;
    for (let y = 51; y <= 145; y += 10) stroke(paint, x - 45, y, x + 45, y);
    paint.restore();
  }

  paint.textAlign = 'center';
  paint.textBaseline = 'middle';
  paintScale(paint, airspeed);
  paintScale(paint, altitude);
  paintScale(paint, vertical);
  bezel(paint, attitude);
  bezel(paint, compass);
  bezel(paint, turn);

  // A standard-rate mark gives the player a reference for 3°/s in either direction.
  paint.strokeStyle = ink;
  paint.lineWidth = 3;
  paint.beginPath();
  paint.arc(turn[0], turn[1], 52, radians(195), radians(345));
  paint.stroke();
  for (const angle of [-30, 0, 30].map(radians)) {
    const x = turn[0] + 52 * Math.sin(angle);
    const y = turn[1] - 52 * Math.cos(angle);
    stroke(paint, x, y, x + 8 * Math.sin(angle), y - 8 * Math.cos(angle));
  }
  paint.fillStyle = '#c4cec0';
  paint.font = '650 12px system-ui';
  paint.fillText('TURN', turn[0], turn[1] + 37);
  paint.fillText('L', turn[0] - 53, turn[1] + 15);
  paint.fillText('R', turn[0] + 53, turn[1] + 15);

  const plate = new Mesh(
    new PlaneGeometry(width * meterPerPixel, height * meterPerPixel),
    new MeshStandardMaterial({ map, roughness: 0.83 }),
  );
  plate.position.z = 0.066;
  fascia.add(plate);

  function mount(object: Group | Mesh, [x, y]: Point, z: number): void {
    object.position.set((x - width / 2) * meterPerPixel, (height / 2 - y) * meterPerPixel, z);
    fascia.add(object);
  }

  const indicator = new MeshBasicMaterial({ color: 0xffd98c });
  function makeNeedle(scale: Scale) {
    const needle = new Group();
    const pointer = new Mesh(new BoxGeometry(0.0045, 0.084, 0.002), indicator);
    pointer.position.y = 0.037;
    needle.add(pointer, new Mesh(new CircleGeometry(0.008, 16), indicator));
    mount(needle, scale.center, 0.070);
    return (value: number) => { needle.rotation.z = -scaleAngle(scale, value); };
  }
  const setSpeed = makeNeedle(airspeed);
  const setHeight = makeNeedle(altitude);
  const setVertical = makeNeedle(vertical);

  const horizon = canvasTexture(256, 256);
  const globe = new Mesh(new CircleGeometry(radius * meterPerPixel, 48), new MeshBasicMaterial({ map: horizon.map }));
  mount(globe, attitude, 0.069);

  const headingCard = canvasTexture(256, 256);
  const cardPaint = headingCard.paint;
  circle(cardPaint, 128, 128, 128, '#172322');
  cardPaint.textAlign = 'center';
  cardPaint.textBaseline = 'middle';
  cardPaint.strokeStyle = ink;
  cardPaint.fillStyle = ink;
  cardPaint.font = '650 22px system-ui';
  for (let i = 0; i < 36; i++) {
    cardPaint.save();
    cardPaint.translate(128, 128);
    cardPaint.rotate(radians(i * 10));
    const label = i % 9 === 0 ? ['N', 'E', 'S', 'W'][i / 9] : i % 3 === 0 ? String(i) : undefined;
    cardPaint.lineWidth = label ? 3 : 1.5;
    stroke(cardPaint, 0, -113, 0, label ? -97 : -105);
    if (label) cardPaint.fillText(label, 0, -78);
    cardPaint.restore();
  }
  const card = new Mesh(new CircleGeometry(radius * meterPerPixel, 48), new MeshBasicMaterial({ map: headingCard.map }));
  mount(card, compass, 0.069);

  const centerLine = new Mesh(new BoxGeometry(0.004, 0.026, 0.002), indicator);
  mount(centerLine, [compass[0], compass[1] - 66], 0.072);
  const turnPlane = new Group();
  const wings = new Mesh(new BoxGeometry(0.105, 0.004, 0.003), indicator);
  const tail = new Mesh(new BoxGeometry(0.006, 0.038, 0.003), indicator);
  wings.position.y = 0.006;
  turnPlane.add(wings, tail);
  mount(turnPlane, [turn[0], turn[1] - 3], 0.071);

  let lastBank = Infinity;
  let lastPitch = Infinity;
  return (state: FlightState, speedKnots: number, height: number) => {
    setSpeed(speedKnots);
    setHeight(height);
    setVertical(state.velocity[1]);
    card.rotation.z = state.heading;
    const turnRate = state.yawRate + 0.20 * state.rollRate;
    turnPlane.rotation.z = -Math.min(radians(48), Math.max(radians(-48), 10 * turnRate));
    if (Math.abs(lastBank - state.bank) >= radians(0.05) || Math.abs(lastPitch - state.pitch) >= radians(0.05)) {
      drawAttitude(horizon.paint, state.bank, state.pitch);
      horizon.map.needsUpdate = true;
      lastBank = state.bank;
      lastPitch = state.pitch;
    }
  };
}
