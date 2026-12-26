import {
  BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, SphereGeometry, SRGBColorSpace, Vector3,
} from 'three';

const dialArc = 1.5 * Math.PI;
const dialStart = -0.75 * Math.PI;

function drawDial(paint: CanvasRenderingContext2D, x: number, unit: string, maximum: number): void {
  paint.fillStyle = '#111d1c';
  paint.strokeStyle = '#74857d';
  paint.lineWidth = 2;
  paint.beginPath();
  paint.arc(x, 58, 48, 0, 2 * Math.PI);
  paint.fill();
  paint.stroke();

  paint.strokeStyle = '#b9c5b5';
  paint.fillStyle = '#d6dbc7';
  paint.font = '11px system-ui';
  paint.textAlign = 'center';
  paint.textBaseline = 'middle';
  for (let i = 0; i <= 8; i++) {
    const angle = dialStart + dialArc * i / 8;
    const sine = Math.sin(angle);
    const cosine = Math.cos(angle);
    const mark = i % 2 === 0 ? 34 : 39;
    paint.beginPath();
    paint.moveTo(x + 43 * sine, 58 - 43 * cosine);
    paint.lineTo(x + mark * sine, 58 - mark * cosine);
    paint.stroke();
    if (i % 2 === 0) paint.fillText(String(maximum * i / 8), x + 27 * sine, 58 - 27 * cosine);
  }
  paint.fillText(unit, x, 87);
}

export function createCockpit() {
  const cockpit = new Group();
  const trim = new MeshStandardMaterial({ color: 0x2b3b3b, roughness: 0.8 });
  const panel = new MeshStandardMaterial({ color: 0x354542, roughness: 0.9 });
  const cowling = new MeshStandardMaterial({ color: 0x246864, roughness: 0.54 });

  const nose = new Mesh(new SphereGeometry(1, 24, 16), cowling);
  nose.position.set(0, 0.08, -2.60);
  nose.scale.set(0.55, 0.36, 0.76);
  cockpit.add(nose);

  const dash = new Mesh(new SphereGeometry(1, 32, 16), trim);
  dash.position.set(0, 0.56, -1.91);
  dash.scale.set(0.74, 0.046, 0.29);
  cockpit.add(dash);

  const fascia = new Group();
  fascia.position.set(0, 0.37, -1.69);
  fascia.rotation.x = -0.18;
  fascia.add(new Mesh(new BoxGeometry(1.44, 0.39, 0.13), panel));
  cockpit.add(fascia);

  for (const side of [-1, 1]) {
    // Outer windshield posts leave the runway and horizon open through the middle.
    const bottom = new Vector3(side * 0.70, 0.54, -1.76);
    const top = new Vector3(side * 0.71, 1.15, -0.84);
    const direction = top.clone().sub(bottom);
    const post = new Mesh(new CylinderGeometry(0.027, 0.032, direction.length(), 10), trim);
    post.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), direction.normalize());
    post.position.copy(bottom).lerp(top, 0.5);
    cockpit.add(post);
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const paint = canvas.getContext('2d');
  if (!paint) throw new Error('Could not create cockpit texture');
  paint.fillStyle = '#344441';
  paint.fillRect(0, 0, canvas.width, canvas.height);
  for (const x of [76, 436]) {
    paint.fillStyle = '#212c2c';
    paint.fillRect(x - 36, 33, 72, 47);
    paint.fillStyle = '#687972';
    for (let y = 39; y < 78; y += 8) paint.fillRect(x - 29, y, 58, 2);
  }
  drawDial(paint, 189, 'kt', 160);
  drawDial(paint, 323, 'm AGL', 2000);

  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const plate = new Mesh(new PlaneGeometry(1.42, 0.355), new MeshStandardMaterial({ map, roughness: 0.85 }));
  plate.position.z = 0.066;
  fascia.add(plate);

  const indicator = new MeshBasicMaterial({ color: 0xf2c586 });
  function makeNeedle(x: number) {
    const needle = new Group();
    const pointer = new Mesh(new BoxGeometry(0.006, 0.092, 0.002), indicator);
    pointer.position.y = 0.041;
    needle.add(pointer, new Mesh(new SphereGeometry(0.007, 12, 8), indicator));
    needle.position.set((x - 256) * 1.42 / 512, (64 - 58) * 0.355 / 128, 0.069);
    fascia.add(needle);
    return needle;
  }
  const speedNeedle = makeNeedle(189);
  const heightNeedle = makeNeedle(323);

  return {
    cockpit,
    update(speedKnots: number, height: number) {
      speedNeedle.rotation.z = -(dialStart + dialArc * Math.min(speedKnots / 160, 1));
      heightNeedle.rotation.z = -(dialStart + dialArc * Math.min(height / 2000, 1));
    },
  };
}
