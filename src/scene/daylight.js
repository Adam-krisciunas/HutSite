import * as THREE from 'three';

// A fixed, low morning sun over the pass. The dome and the shadows share
// one direction, independent of the time chosen in the observing chart.
export const SUN_DIRECTION = new THREE.Vector3(-0.087, 0.239, -1).normalize();

// Like the night dome, this shader outputs display colors directly. Project
// cloud cover onto a horizontal plane so it recedes toward the horizon.
export const daylightShader = /* glsl */ `
  uniform vec3 uSun;
  uniform float uCloudTime;
  uniform bool uDay;

  float cloudNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f*f*(3.0 - 2.0*f);
    return mix(mix(hash21(i), hash21(i + vec2(1,0)), f.x),
               mix(hash21(i + vec2(0,1)), hash21(i + vec2(1,1)), f.x), f.y);
  }

  float cloudField(vec2 uv) {
    mat2 oct = mat2(1.71, -1.14, 1.14, 1.71);
    float v = 0.0;
    float weight = 0.52;
    for (int i = 0; i < 5; i++) {
      v += weight * cloudNoise(uv);
      uv = oct * uv + 13.6;
      weight *= 0.49;
    }
    return v;
  }

  vec3 morning(vec3 dir, float h) {
    float d = length(dir - uSun);
    float nearSun = exp(-2.9 * d);
    vec3 haze = mix(vec3(0.86, 0.89, 0.86), vec3(1.0, 0.81, 0.59), nearSun);
    vec3 sky = mix(haze, vec3(0.25, 0.62, 0.84), smoothstep(0.0, 0.335, h));
    sky = mix(sky, vec3(0.095, 0.35, 0.655), smoothstep(0.29, 1.0, h));

    vec2 uv = dir.xz / (h + 0.075) * 1.65 + vec2(2.8 + uCloudTime * 0.004, 0.27);
    float field = cloudField(uv);
    float cloud = smoothstep(0.526, 0.69, field) * smoothstep(0.0, 0.19, h);
    float shade = smoothstep(0.47, 0.83, field);
    vec3 vapor = mix(vec3(1., 0.985, 0.93), vec3(0.70, 0.79, 0.85), shade);
    vapor += vec3(0.21, 0.085, 0.01) * nearSun;
    sky = mix(sky, vapor, cloud * 0.90);
    sky = mix(sky, vec3(1.0, 0.89, 0.67), 0.57 * nearSun);
    sky += vec3(0.27, 0.156, 0.04) * exp(-12.0 * d);
    sky += vec3(0.14, 0.057, 0.015) * exp(-44.0 * d);
    return mix(sky, vec3(1., 1., 0.97), 1.0 - smoothstep(0.021, 0.023, d));
  }
`;
