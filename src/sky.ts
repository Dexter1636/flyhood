import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';

export function createSky(horizon: Color, sunDirection: Vector3) {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      horizon: { value: horizon },
      zenith: { value: new Color(0x4988b6) },
      sunDirection: { value: sunDirection },
      sunlight: { value: new Color(0xffedce) },
    },
    vertexShader: `
      varying vec3 skyDirection;
      void main() {
        skyDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 horizon;
      uniform vec3 zenith;
      uniform vec3 sunDirection;
      uniform vec3 sunlight;
      varying vec3 skyDirection;
      void main() {
        vec3 direction = normalize(skyDirection);
        float elevation = max(direction.y, 0.0);
        float glow = max(dot(direction, sunDirection), 0.0);
        vec3 color = mix(horizon, zenith, 1.0 - exp(-3.2 * elevation));
        color = mix(color, sunlight, pow(glow, 12.0) * 0.18);
        color = mix(color, sunlight, smoothstep(0.99982, 0.99994, glow) * 0.85);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
  const dome = new Mesh(new SphereGeometry(9000, 32, 16), material);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  return dome;
}
