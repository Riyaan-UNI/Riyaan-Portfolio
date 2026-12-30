import * as THREE from "three";

// ---------------------------------------------------------------------------
// Deterministic 2D hash + value noise + domain-warped hydraulic erosion noise
// ---------------------------------------------------------------------------
function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);

  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);

  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2(x: number, z: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * freq, z * freq);
    norm += amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return sum / norm;
}

/**
 * Multi-octave ridged + domain-warped erosion heightmap.
 * Keeps the house, stone pathway, road, mailbox, and rail cart clearing flat
 * while sculpting realistic gullied autumn hills in the surround.
 */
export function sampleErosionHeight(x: number, z: number): number {
  // Smooth mask around the home/road/rail clearing (in worldGroup local space)
  const dx = Math.max(0, Math.abs(x) - 13.5);
  const dzFront = Math.max(0, z - 10.5);
  const dzBack = Math.max(0, -17.5 - z);
  const dz = Math.max(dzFront, dzBack);
  const distFromClearing = Math.hypot(dx, dz);
  const clearingMask = THREE.MathUtils.smoothstep(distFromClearing, 0, 26);
  if (clearingMask <= 0.001) return 0;

  // Domain warp simulating flow lines
  const warpX = fbm2(x * 0.028 + 3.1, z * 0.028 - 1.7, 3) - 0.5;
  const warpZ = fbm2(x * 0.028 - 5.4, z * 0.028 + 4.2, 3) - 0.5;
  const wx = x * 0.032 + warpX * 1.45;
  const wz = z * 0.032 + warpZ * 1.45;

  // Ridged erosion gullies
  let ridgeSum = 0;
  let amp = 0.58;
  let freq = 1.0;
  let weight = 1.0;
  for (let i = 0; i < 4; i++) {
    const n = 1 - Math.abs(noise2(wx * freq, wz * freq) * 2 - 1);
    const eroded = n * n * weight;
    weight = Math.min(1, Math.max(0.25, eroded * 1.4));
    ridgeSum += eroded * amp;
    freq *= 2.15;
    amp *= 0.45;
  }

  const macro = fbm2(x * 0.015 + 1.2, z * 0.015 + 2.8, 3);
  const backSlope = z < -18 ? THREE.MathUtils.smoothstep(-z, 18, 72) * 7.5 : 0;
  const sideHills = Math.abs(x) > 15 ? THREE.MathUtils.smoothstep(Math.abs(x), 15, 68) * 5.2 : 0;

  return clearingMask * (macro * 3.8 + ridgeSum * 5.4 + backSlope + sideHills - 1.2);
}

// ---------------------------------------------------------------------------
// Procedural PBR Texture Sets (map + bumpMap + roughnessMap)
// ---------------------------------------------------------------------------
export type PBRSet = {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
};

type PBRKind = "grass" | "stone" | "plaster" | "timber" | "slate" | "redWood" | "paper" | "metal";

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  return [c, ctx];
}

export function createProceduralPBR(kind: PBRKind, repeatX = 1, repeatY = 1): PBRSet {
  const size = 256;
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);

  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const u = x / size;
      const v = y / size;

      let r = 128;
      let g = 128;
      let b = 128;
      let h = 128;
      let rough = 200;

      if (kind === "grass") {
        const n1 = fbm2(u * 10, v * 10, 4);
        const n2 = noise2(u * 48, v * 48);
        const erode = Math.abs(noise2(u * 22 + 3, v * 22 - 2) * 2 - 1);
        const autumnTint = THREE.MathUtils.smoothstep(n1, 0.45, 0.85);
        r = 82 + n1 * 48 + autumnTint * 52 + (n2 - 0.5) * 22;
        g = 104 + n1 * 44 + autumnTint * 16 + (n2 - 0.5) * 20;
        b = 46 + n1 * 22 + (n2 - 0.5) * 14;
        h = 60 + n2 * 130 + (1 - erode) * 55;
        rough = 210 + (1 - n1) * 35;
      } else if (kind === "stone") {
        const row = Math.floor(v * 6);
        const offset = (row % 2) * 0.5;
        const bx = (u * 4 + offset) % 1;
        const by = (v * 6) % 1;
        const mortar = bx < 0.05 || bx > 0.95 || by < 0.07 || by > 0.93 ? 1 : 0;
        const n = fbm2(u * 14 + row * 0.7, v * 14, 4);
        const pit = noise2(u * 42, v * 42);
        const base = mortar ? 96 : 132 + n * 48 + (pit - 0.5) * 28;
        r = base + 8;
        g = base + 2;
        b = base - 8;
        h = mortar ? 40 : 120 + n * 75 + pit * 45;
        rough = mortar ? 245 : 195 + (1 - n) * 45;
      } else if (kind === "plaster") {
        const n = fbm2(u * 9, v * 9, 4);
        const grit = noise2(u * 56, v * 56);
        r = 224 + (n - 0.5) * 26 + (grit - 0.5) * 12;
        g = 211 + (n - 0.5) * 24 + (grit - 0.5) * 10;
        b = 184 + (n - 0.5) * 22 + (grit - 0.5) * 10;
        h = 100 + n * 95 + grit * 45;
        rough = 212 + (1 - n) * 32;
      } else if (kind === "timber") {
        const warp = fbm2(u * 4, v * 18, 3) * 0.25;
        const grain = 0.5 + 0.5 * Math.sin((u * 18 + warp * 8) * Math.PI * 2);
        const crack = noise2(u * 30, v * 6);
        const dark = crack < 0.14 ? 0.65 : 1;
        r = (66 + grain * 34) * dark;
        g = (44 + grain * 24) * dark;
        b = (28 + grain * 15) * dark;
        h = 85 + grain * 105 - (1 - dark) * 80;
        rough = 182 + (1 - grain) * 58;
      } else if (kind === "slate") {
        const row = Math.floor(v * 10);
        const offset = (row % 2) * 0.5;
        const sx = (u * 8 + offset) % 1;
        const sy = (v * 10) % 1;
        const edge = sx < 0.04 || sy < 0.09 ? 1 : 0;
        const n = fbm2(u * 16 + row * 1.3, v * 16, 3);
        const shade = 0.85 + hash2(Math.floor(u * 8 + offset), row) * 0.3;
        r = (62 + n * 24) * shade * (edge ? 0.6 : 1);
        g = (52 + n * 22) * shade * (edge ? 0.6 : 1);
        b = (56 + n * 26) * shade * (edge ? 0.6 : 1);
        h = edge ? 30 : 120 + sy * 80 + n * 40;
        rough = edge ? 235 : 150 + n * 65;
      } else if (kind === "redWood") {
        const plank = Math.floor(v * 5);
        const seam = ((v * 5) % 1) < 0.06 ? 1 : 0;
        const grain = fbm2(u * 22, v * 4 + plank * 0.4, 3);
        const wear = noise2(u * 38, v * 38);
        r = (176 + (grain - 0.5) * 34) * (seam ? 0.58 : 1);
        g = (42 + (grain - 0.5) * 18) * (seam ? 0.58 : 1);
        b = (34 + (grain - 0.5) * 14) * (seam ? 0.58 : 1);
        h = seam ? 35 : 125 + grain * 70 + wear * 30;
        rough = seam ? 240 : 125 + (1 - wear) * 75;
      } else if (kind === "paper") {
        const fiber = fbm2(u * 24, v * 24, 3);
        const speck = noise2(u * 80, v * 80);
        r = 242 + (fiber - 0.5) * 12 + (speck - 0.5) * 8;
        g = 236 + (fiber - 0.5) * 12 + (speck - 0.5) * 8;
        b = 223 + (fiber - 0.5) * 14 + (speck - 0.5) * 8;
        h = 115 + fiber * 60 + speck * 40;
        rough = 215 + (1 - fiber) * 30;
      } else if (kind === "metal") {
        const brush = fbm2(u * 6, v * 72, 3);
        const micro = noise2(u * 40, v * 40);
        r = 44 + brush * 22 + (micro - 0.5) * 10;
        g = 50 + brush * 24 + (micro - 0.5) * 10;
        b = 58 + brush * 26 + (micro - 0.5) * 10;
        h = 110 + brush * 70 + micro * 25;
        rough = 85 + brush * 60;
      }

      aImg.data[i] = Math.max(0, Math.min(255, r));
      aImg.data[i + 1] = Math.max(0, Math.min(255, g));
      aImg.data[i + 2] = Math.max(0, Math.min(255, b));
      aImg.data[i + 3] = 255;

      const hv = Math.max(0, Math.min(255, h));
      bImg.data[i] = hv;
      bImg.data[i + 1] = hv;
      bImg.data[i + 2] = hv;
      bImg.data[i + 3] = 255;

      const rv = Math.max(0, Math.min(255, rough));
      rImg.data[i] = rv;
      rImg.data[i + 1] = rv;
      rImg.data[i + 2] = rv;
      rImg.data[i + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const finalize = (c: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = 4;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const map = finalize(albedoC, true);
  const bumpMap = finalize(bumpC, false);
  const roughnessMap = finalize(roughC, false);

  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// Rayleigh + Mie Atmospheric Scattering Sky Dome Shader
// ---------------------------------------------------------------------------
export function createAtmosphereSkyMaterial(sunDir: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uReveal: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz - cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uReveal;
      uniform float uTime;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float mu = max(dot(dir, normalize(uSunDir)), 0.0);
        float elev = clamp(dir.y, 0.0, 1.0);

        // Rayleigh sky gradient (crisp autumn blue zenith -> warm golden horizon)
        vec3 zenith = vec3(0.16, 0.34, 0.62);
        vec3 midSky = vec3(0.56, 0.66, 0.78);
        vec3 horizon = vec3(0.98, 0.70, 0.44);
        vec3 below = vec3(0.32, 0.28, 0.22);

        vec3 rayleigh = mix(horizon, midSky, smoothstep(0.0, 0.32, elev));
        rayleigh = mix(rayleigh, zenith, smoothstep(0.24, 0.92, elev));
        if (dir.y < 0.0) {
          rayleigh = mix(horizon, below, clamp(-dir.y * 5.0, 0.0, 1.0));
        }

        // Mie forward scattering aureole around low autumn sun
        float miePhase = pow(mu, 10.0) * 0.62 + pow(mu, 64.0) * 1.15;
        float sunDisc = smoothstep(0.9968, 0.9986, mu);
        vec3 sunColor = vec3(1.0, 0.86, 0.62);

        vec3 sky = rayleigh + sunColor * miePhase * (0.65 + 0.35 * (1.0 - elev));
        sky += vec3(1.25, 1.08, 0.82) * sunDisc * 2.1;

        // Warm horizon dust band
        float band = exp(-abs(dir.y) * 9.0) * (0.45 + 0.55 * pow(mu, 3.0));
        sky += vec3(0.95, 0.56, 0.30) * band * 0.32;

        vec3 obsidian = vec3(0.031, 0.035, 0.042);
        vec3 finalColor = mix(obsidian, sky, clamp(uReveal, 0.0, 1.0));
        gl_FragColor = vec4(finalColor, 1.0);
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// Volumetric Raymarched fBM Cloud Layer Shader (with Mie silver lining)
// ---------------------------------------------------------------------------
export function createVolumetricCloudMaterial(sunDir: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uTime: { value: 0 },
      uReveal: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vDir = normalize(wp.xyz - cameraPosition);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uReveal;
      varying vec3 vDir;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 5; i++) {
          v += a * vnoise(p);
          p = rot * p * 2.04 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vDir);
        if (dir.y < 0.04 || uReveal <= 0.01) discard;

        vec3 sun = normalize(uSunDir);
        float mu = max(dot(dir, sun), 0.0);

        // Multi-layer volumetric raymarch across curved cloud deck
        vec3 accumColor = vec3(0.0);
        float transmittance = 1.0;

        for (int i = 0; i < 6; i++) {
          float layer = float(i) / 5.0;
          float h = 1.0 + layer * 0.48;
          vec2 uv = dir.xz / max(dir.y, 0.09) * h * 0.55;
          uv += vec2(uTime * (0.018 + layer * 0.004), uTime * 0.008);

          float d = fbm(uv);
          float density = smoothstep(0.49, 0.78, d) * 0.42;

          if (density > 0.005) {
            // Directional sun shadow step inside cloud volume
            float shadowSample = fbm(uv + sun.xz * 0.16);
            float lit = exp(-max(shadowSample - d, 0.0) * 5.2);

            vec3 shadeCol = vec3(0.54, 0.52, 0.58);
            vec3 brightCol = mix(vec3(1.0, 0.90, 0.78), vec3(1.0, 0.78, 0.52), 0.45);
            vec3 silverLining = vec3(1.2, 0.92, 0.62) * pow(mu, 6.0) * 0.65;

            vec3 stepColor = mix(shadeCol, brightCol, clamp(lit * 0.85 + layer * 0.25, 0.0, 1.0)) + silverLining;
            float alpha = 1.0 - exp(-density * 1.45);
            accumColor += transmittance * stepColor * alpha;
            transmittance *= (1.0 - alpha);
            if (transmittance < 0.04) break;
          }
        }

        float horizonFade = smoothstep(0.04, 0.22, dir.y);
        float alphaOut = (1.0 - transmittance) * horizonFade * clamp(uReveal, 0.0, 1.0) * 0.92;
        if (alphaOut <= 0.01) discard;

        gl_FragColor = vec4(accumColor / max(1.0 - transmittance, 0.001), alphaOut);
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// Wave Shaders: Wind-Rippled Instanced Grass & Billowing Open Curtains
// ---------------------------------------------------------------------------
export function createWaveGrassMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.38, -0.74).normalize() },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying float vHeight;
      varying float vWave;
      varying vec3 vColorSeed;

      void main() {
        vHeight = uv.y;
        vec4 instPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float w1 = sin(uTime * 1.8 + instPos.x * 0.28 + instPos.z * 0.19);
        float w2 = cos(uTime * 2.7 + instPos.z * 0.42 - instPos.x * 0.14);
        float gust = (w1 * 0.65 + w2 * 0.35);
        vWave = gust;

        vec3 pos = position;
        float bend = uv.y * uv.y;
        pos.x += gust * 0.24 * bend;
        pos.z += w2 * 0.11 * bend;

        float seed = fract(sin(dot(instPos.xz, vec2(12.9898, 78.233))) * 43758.5453);
        vColorSeed = vec3(seed);

        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vHeight;
      varying float vWave;
      varying vec3 vColorSeed;

      void main() {
        vec3 rootCol = vec3(0.16, 0.21, 0.09);
        vec3 tipGreen = vec3(0.45, 0.54, 0.20);
        vec3 tipGold = vec3(0.76, 0.56, 0.22);
        vec3 tip = mix(tipGreen, tipGold, smoothstep(0.45, 0.95, vColorSeed.x));

        vec3 col = mix(rootCol, tip, smoothstep(0.0, 1.0, vHeight));
        // Sunlit shimmer riding across wave crests
        col += vec3(0.14, 0.10, 0.04) * smoothstep(0.15, 0.9, vWave) * vHeight;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createCurtainWaveMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying float vRipple;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float hang = 1.0 - uv.y;
        float wave = sin(uTime * 2.1 + uv.y * 5.0 + pos.x * 2.2) * 0.075 * hang;
        pos.z += wave + abs(wave) * 0.35;
        vRipple = wave;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vRipple;
      void main() {
        vec3 cream = vec3(0.96, 0.92, 0.84);
        vec3 shadow = vec3(0.78, 0.72, 0.62);
        vec3 col = mix(shadow, cream, 0.55 + vRipple * 4.2 + vUv.y * 0.2);
        gl_FragColor = vec4(col, 0.94);
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// Post-Processing Shader: Directional Radial Motion Blur + Filmic Colour Grading
// ---------------------------------------------------------------------------
export const CinemaPostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uBlurStrength: { value: 0 },
    uGradeMix: { value: 0 },
    uTime: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uBlurStrength;
    uniform float uGradeMix;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec2 center = vec2(0.5, 0.48);
      vec2 dir = vUv - center;
      float dist = length(dir);

      // Dynamic radial motion blur during high-speed goggles flight
      vec3 col = vec3(0.0);
      if (uBlurStrength > 0.001) {
        float total = 0.0;
        for (int i = 0; i < 8; i++) {
          float t = float(i) / 7.0;
          float w = 1.0 - t * 0.55;
          vec2 sampleUv = clamp(vUv - dir * uBlurStrength * t * (0.4 + dist * 0.9), 0.001, 0.999);
          col += texture2D(tDiffuse, sampleUv).rgb * w;
          total += w;
        }
        col /= total;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      // Filmic colour grading (golden-hour split-tone + subtle S-curve + vignette)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadows = col * vec3(0.92, 0.96, 1.05);
      vec3 highlights = col * vec3(1.06, 1.01, 0.92);
      vec3 graded = mix(shadows, highlights, smoothstep(0.18, 0.78, luma));

      // Gentle contrast S-curve
      graded = clamp((graded - 0.5) * 1.06 + 0.5, 0.0, 1.0);
      // Warm vibrancy boost
      graded = mix(vec3(luma), graded, 1.08);
      // Soft vignette
      float vig = 1.0 - smoothstep(0.45, 0.92, dist) * 0.24;
      graded *= vig;

      // Subtle cinema grain
      float grain = (fract(sin(dot(vUv * (uTime + 1.0), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;
      graded += grain;

      vec3 outCol = mix(col, graded, clamp(uGradeMix, 0.0, 1.0));
      gl_FragColor = vec4(clamp(outCol, 0.0, 1.0), 1.0);
    }
  `,
};
