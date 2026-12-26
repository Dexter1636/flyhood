import { MeshStandardMaterial } from 'three';

export type WaterTime = { value: number };

export function createCityWater(time: WaterTime): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: 0x48767b, roughness: 0.65 });
  material.onBeforeCompile = shader => {
    shader.uniforms.waterTime = time;
    shader.vertexShader = 'varying vec3 vCityWater;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvCityWater = (modelMatrix * vec4(position, 1.0)).xyz;',
    );
    shader.fragmentShader = `
      varying vec3 vCityWater;
      uniform float waterTime;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 p = vCityWater.xz;
      float phase = dot(p, vec2(0.23, 0.93)) + 2.2 * sin(p.x * 0.032 + p.y * 0.017) - waterTime * 1.3;
      float crossWave = dot(p, vec2(-0.58, 0.37)) + 1.8 * cos(p.y * 0.043) + waterTime * 0.94;
      float wave = sin(phase) * (1.0 - smoothstep(0.5, 2.2, fwidth(phase)));
      wave *= 0.75 + 0.25 * sin(p.x * 0.035 - p.y * 0.012);
      wave += 0.53 * sin(crossWave) * (1.0 - smoothstep(0.5, 2.2, fwidth(crossWave)));
      float swell = sin(p.x * 0.013 + p.y * 0.008) * sin(p.y * 0.016 - waterTime * 0.22);
      vec3 eye = normalize(cameraPosition - vCityWater);
      float reflectSky = pow(1.0 - clamp(eye.y, 0.0, 1.0), 3.0);
      diffuseColor.rgb *= 0.96 + 0.061 * wave + 0.023 * swell;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.39, 0.53, 0.56), 0.28 * reflectSky);
    `);
  };
  material.customProgramCacheKey = () => 'flyhood-city-water';
  return material;
}
