import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { pickRandomDispatch, type ContactDispatch } from "../data/contactDispatches";
import {
  CinemaPostShader,
  createAtmosphereSkyMaterial,
  createCurtainWaveMaterial,
  createProceduralPBR,
  createVolumetricCloudMaterial,
  createWaveGrassMaterial,
  sampleErosionHeight,
  type PBRSet,
} from "../three/paperPlaneShaders";

const INTRO_SEEN_KEY = "riyaan-contact-plane-seen";
const PHI = (1 + Math.sqrt(5)) / 2;
const SPIRAL_B = Math.log(PHI) / (Math.PI / 2);

type Phase = "desk" | "fold" | "golden" | "weave" | "impact" | "cart";

function getWeekendDispatchInfo() {
  const now = new Date();
  const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const monthNames = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];
  const day = now.getDay();
  const isWeekend = day === 0 || day === 6;

  const next = new Date(now);
  const daysUntilSat = isWeekend ? (day === 6 ? 7 : 6) : 6 - day;
  next.setDate(now.getDate() + daysUntilSat);
  next.setHours(9, 0, 0, 0);

  const diffMs = Math.max(0, next.getTime() - now.getTime());
  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const remDays = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;

  return {
    dayNum: String(now.getDate()).padStart(2, "0"),
    weekday: dayNames[day] ?? "Day",
    month: monthNames[now.getMonth()] ?? "",
    countdown: isWeekend
      ? "Cart departs this weekend"
      : `Next rail run in ${remDays}d ${remHours}h`,
  };
}

function makeLabelTexture(
  lines: string[],
  bg: string,
  fg: string,
  opts?: { width?: number; height?: number; fontSize?: number; border?: string },
) {
  const w = opts?.width ?? 512;
  const h = opts?.height ?? 160;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.CanvasTexture(canvas);

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  if (opts?.border) {
    ctx.strokeStyle = opts.border;
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
  }

  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fontSize = opts?.fontSize ?? 46;
  ctx.font = `700 ${fontSize}px ui-sans-serif, system-ui, "Segoe UI", sans-serif`;

  const lineHeight = fontSize * 1.18;
  const startY = h / 2 - ((lines.length - 1) * lineHeight) / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, w / 2, startY + i * lineHeight);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createAudioKit() {
  let ctx: AudioContext | null = null;
  const ensure = () => {
    if (typeof window === "undefined") return null;
    if (!ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return ctx;
  };

  const playNoiseBurst = (dur: number, freq: number, gainPeak: number, q = 1.2) => {
    const c = ensure();
    if (!c) return;
    const now = c.currentTime;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);
    const g = c.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainPeak, now + dur * 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(c.destination);
    src.start(now);
  };

  return {
    fold() {
      playNoiseBurst(0.24, 1500, 0.08, 1.5);
    },
    whoosh() {
      playNoiseBurst(0.85, 620, 0.055, 0.85);
    },
    bonk() {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(84, now + 0.2);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.22, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.26);
      playNoiseBurst(0.08, 1100, 0.08, 1.8);
    },
    stamp() {
      const c = ensure();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.18, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(g);
      g.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    },
    dispose() {
      if (ctx) {
        void ctx.close().catch(() => {});
        ctx = null;
      }
    },
  };
}

function buildFoldablePlane(paperPBR: PBRSet) {
  const root = new THREE.Group();
  const paperMat = new THREE.MeshStandardMaterial({
    map: paperPBR.map,
    bumpMap: paperPBR.bumpMap,
    bumpScale: 0.025,
    roughnessMap: paperPBR.roughnessMap,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const innerMat = new THREE.MeshStandardMaterial({
    color: 0xe6ddd0,
    bumpMap: paperPBR.bumpMap,
    bumpScale: 0.02,
    roughnessMap: paperPBR.roughnessMap,
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const makeTri = (verts: number[], uvs: number[], mat: THREE.Material) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    return mesh;
  };

  const leftWing = new THREE.Group();
  leftWing.add(makeTri([0, 0, -1.6, 0, 0, 1.1, -1.25, 0, 1.1], [0.5, 1, 0.5, 0, 0, 0], paperMat));
  const rightWing = new THREE.Group();
  rightWing.add(makeTri([0, 0, -1.6, 1.25, 0, 1.1, 0, 0, 1.1], [0.5, 1, 1, 0, 0.5, 0], paperMat));

  const leftKeel = new THREE.Group();
  leftKeel.add(makeTri([0, 0, -1.6, 0, 0, 1.1, -0.34, 0, 1.1], [0.5, 1, 0.5, 0, 0.35, 0], innerMat));
  const rightKeel = new THREE.Group();
  rightKeel.add(makeTri([0, 0, -1.6, 0.34, 0, 1.1, 0, 0, 1.1], [0.5, 1, 0.65, 0, 0.5, 0], innerMat));

  root.add(leftWing, rightWing, leftKeel, rightKeel);

  const setFold = (t: number) => {
    const e = Math.min(1, Math.max(0, t));
    const eased = e < 0.5 ? 2 * e * e : 1 - Math.pow(-2 * e + 2, 2) / 2;
    leftKeel.rotation.z = eased * 1.48;
    rightKeel.rotation.z = -eased * 1.48;
    leftWing.rotation.z = eased * -0.18;
    rightWing.rotation.z = eased * 0.18;
    leftWing.position.y = eased * 0.04;
    rightWing.position.y = eased * 0.04;
  };

  setFold(0);
  return { root, setFold };
}

function buildSmallParkedPlane(paperPBR: PBRSet, color = 0xf6f1e6) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color,
    bumpMap: paperPBR.bumpMap,
    bumpScale: 0.015,
    roughnessMap: paperPBR.roughnessMap,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const verts = new Float32Array([
    0, 0, -0.65, 0, -0.06, 0.45, -0.46, 0.08, 0.45,
    0, 0, -0.65, 0.46, 0.08, 0.45, 0, -0.06, 0.45,
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  g.add(m);
  return g;
}

export default function PaperPlaneIntro() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const startFlightRef = useRef<(() => void) | null>(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [phase, setPhase] = useState<Phase>("desk");
  const [dispatch, setDispatch] = useState<ContactDispatch>(() => pickRandomDispatch());
  const [calendarInfo] = useState(() => getWeekendDispatchInfo());

  const finishAndScroll = (markSeen = true) => {
    if (markSeen) {
      try {
        window.sessionStorage.setItem(INTRO_SEEN_KEY, "1");
      } catch {
        // ignore
      }
    }
    setClosing(true);
    document.body.style.overflow = "";
    window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
      setPhase("desk");
      const target = document.getElementById("contact-dossier");
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 540);
  };

  const openReplay = () => {
    setDispatch(pickRandomDispatch());
    setPhase("desk");
    setClosing(false);
    setOpen(true);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    try {
      if (window.sessionStorage.getItem(INTRO_SEEN_KEY) === "1") return;
    } catch {
      // play if storage unavailable
    }
    setDispatch(pickRandomDispatch());
    setOpen(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finishAndScroll(true);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !canvasRef.current) return;

    const canvas = canvasRef.current;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    } catch {
      finishAndScroll(false);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    const darkBg = new THREE.Color("#08090a");
    const autumnFogColor = new THREE.Color("#e4b37e");
    scene.background = darkBg.clone();
    scene.fog = new THREE.FogExp2("#08090a", 0.012);

    const camera = new THREE.PerspectiveCamera(54, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 280);
    camera.position.set(0, 2.2, 4.2);
    camera.lookAt(0, 0.2, 0);

    // PMREM environment reflections for PBR metal, slate, and painted wood
    let pmrem: THREE.PMREMGenerator | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      pmrem = new THREE.PMREMGenerator(renderer);
      envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
      scene.environmentIntensity = 0.55;
    } catch {
      // gracefully continue without IBL
    }

    // Post-processing composer: Bloom (sun halation) + Motion Blur + Filmic Colour Grading
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let cinemaPass: ShaderPass | null = null;
    try {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, Math.max(1, window.innerHeight)),
        0.24,
        0.55,
        0.88,
      );
      composer.addPass(bloomPass);
      cinemaPass = new ShaderPass(CinemaPostShader);
      composer.addPass(cinemaPass);
      composer.addPass(new OutputPass());
    } catch {
      composer = null;
    }

    const resize = () => {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      camera.aspect = w / h;
      camera.fov = w < 640 ? 64 : 52;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      if (composer) composer.setSize(w, h);
      if (bloomPass) bloomPass.resolution.set(w, h);
    };
    resize();
    window.addEventListener("resize", resize);

    // Procedural PBR texture sets
    const pbrGrass = createProceduralPBR("grass", 18, 18);
    const pbrStone = createProceduralPBR("stone", 3, 2);
    const pbrPlaster = createProceduralPBR("plaster", 3, 2);
    const pbrTimber = createProceduralPBR("timber", 1, 2);
    const pbrSlate = createProceduralPBR("slate", 4, 3);
    const pbrRedWood = createProceduralPBR("redWood", 2, 1);
    const pbrPaper = createProceduralPBR("paper", 1, 1);
    const pbrMetal = createProceduralPBR("metal", 2, 2);
    const pbrSets = [pbrGrass, pbrStone, pbrPlaster, pbrTimber, pbrSlate, pbrRedWood, pbrPaper, pbrMetal];

    // Golden-hour sun vector
    const sunDir = new THREE.Vector3(0.56, 0.34, -0.76).normalize();

    // Atmospheric Rayleigh + Mie scattering sky dome
    const skyMat = createAtmosphereSkyMaterial(sunDir);
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(210, 32, 20), skyMat);
    scene.add(skyDome);

    // Volumetric multi-layer raymarched fBM clouds
    const cloudMat = createVolumetricCloudMaterial(sunDir);
    const cloudDome = new THREE.Mesh(new THREE.SphereGeometry(185, 32, 20), cloudMat);
    scene.add(cloudDome);

    // Lighting
    const hemi = new THREE.HemisphereLight(0xffe7c2, 0x3b4931, 0.95);
    scene.add(hemi);

    const sunLight = new THREE.DirectionalLight(0xffd28e, 2.5);
    sunLight.position.copy(sunDir).multiplyScalar(55);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 2;
    sunLight.shadow.camera.far = 110;
    sunLight.shadow.camera.left = -30;
    sunLight.shadow.camera.right = 30;
    sunLight.shadow.camera.top = 26;
    sunLight.shadow.camera.bottom = -18;
    scene.add(sunLight);

    const deskLight = new THREE.PointLight(0xfff1d6, 1.5, 18);
    deskLight.position.set(0, 3.4, 1.8);
    scene.add(deskLight);

    // Autumn Suburb Environment
    const worldGroup = new THREE.Group();
    worldGroup.position.set(0, -1.6, -24);
    scene.add(worldGroup);

    // Erosion-sculpted autumn terrain
    const terrainGeo = new THREE.PlaneGeometry(180, 180, 84, 84);
    terrainGeo.rotateX(-Math.PI / 2);
    const tPos = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < tPos.count; i++) {
      const vx = tPos.getX(i);
      const vz = tPos.getZ(i);
      tPos.setY(i, sampleErosionHeight(vx, vz));
    }
    terrainGeo.computeVertexNormals();
    const terrain = new THREE.Mesh(
      terrainGeo,
      new THREE.MeshStandardMaterial({
        map: pbrGrass.map,
        bumpMap: pbrGrass.bumpMap,
        bumpScale: 0.22,
        roughnessMap: pbrGrass.roughnessMap,
        roughness: 0.94,
        metalness: 0.02,
      }),
    );
    terrain.receiveShadow = true;
    worldGroup.add(terrain);

    // Wind-rippled instanced grass blades (custom GLSL wave shader)
    const grassMat = createWaveGrassMaterial();
    grassMat.uniforms.uSunDir.value.copy(sunDir);
    const bladeGeo = new THREE.PlaneGeometry(0.16, 0.56, 1, 3);
    bladeGeo.translate(0, 0.28, 0);
    const bladeCount = 1400;
    const grassInst = new THREE.InstancedMesh(bladeGeo, grassMat, bladeCount);
    const dummy = new THREE.Object3D();
    let placed = 0;
    for (let attempt = 0; attempt < 2600 && placed < bladeCount; attempt++) {
      const gx = (Math.random() - 0.5) * 44;
      const gz = (Math.random() - 0.5) * 38 - 1;
      // Keep road, house footprint, and pathway center clear
      if (gz > 5.4 && gz < 9.9) continue;
      if (Math.abs(gx) < 6.4 && gz < -6.8 && gz > -14.8) continue;
      if (Math.abs(gx - Math.sin(((4.6 - gz) / 11.4) * Math.PI) * 1.1) < 1.2 && gz > -6.8 && gz < 5.0) continue;

      const gy = sampleErosionHeight(gx, gz);
      dummy.position.set(gx, gy - 0.02, gz);
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      const sc = 0.72 + Math.random() * 0.78;
      dummy.scale.set(sc, sc * (0.75 + Math.random() * 0.65), sc);
      dummy.updateMatrix();
      grassInst.setMatrixAt(placed, dummy.matrix);
      placed++;
    }
    grassInst.count = placed;
    grassInst.instanceMatrix.needsUpdate = true;
    worldGroup.add(grassInst);

    // Quiet road strip along the front of the mailbox
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(140, 4.6),
      new THREE.MeshStandardMaterial({
        color: 0x3b3d42,
        bumpMap: pbrStone.bumpMap,
        bumpScale: 0.08,
        roughnessMap: pbrStone.roughnessMap,
        roughness: 0.92,
      }),
    );
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.03, 7.6);
    road.receiveShadow = true;
    worldGroup.add(road);

    // Neatly maintained PBR stone pathway leading to the arched oak door
    const stoneMat = new THREE.MeshStandardMaterial({
      map: pbrStone.map,
      bumpMap: pbrStone.bumpMap,
      bumpScale: 0.14,
      roughnessMap: pbrStone.roughnessMap,
      roughness: 0.9,
      metalness: 0.04,
    });
    for (let i = 0; i < 9; i++) {
      const tile = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.74), stoneMat);
      const t = i / 8;
      tile.position.set(Math.sin(t * Math.PI) * 1.1 - 0.4 * (1 - t), 0.045, 4.6 - t * 11.4);
      tile.rotation.y = Math.cos(t * Math.PI) * -0.14;
      tile.receiveShadow = true;
      worldGroup.add(tile);
    }

    // Medieval timber-and-stone house with full PBR materials
    const house = new THREE.Group();
    house.position.set(0, 0, -10.8);
    worldGroup.add(house);

    const plasterMat = new THREE.MeshStandardMaterial({
      map: pbrPlaster.map,
      bumpMap: pbrPlaster.bumpMap,
      bumpScale: 0.16,
      roughnessMap: pbrPlaster.roughnessMap,
      roughness: 0.92,
    });
    const timberMat = new THREE.MeshStandardMaterial({
      map: pbrTimber.map,
      bumpMap: pbrTimber.bumpMap,
      bumpScale: 0.18,
      roughnessMap: pbrTimber.roughnessMap,
      roughness: 0.86,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      map: pbrSlate.map,
      bumpMap: pbrSlate.bumpMap,
      bumpScale: 0.22,
      roughnessMap: pbrSlate.roughnessMap,
      roughness: 0.68,
      metalness: 0.12,
    });
    const windowGlassMat = new THREE.MeshStandardMaterial({
      color: 0xffe6b3,
      emissive: 0xffbc58,
      emissiveIntensity: 0.62,
      roughness: 0.14,
      metalness: 0.2,
    });
    const curtainMat = createCurtainWaveMaterial();

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(12.2, 1.2, 7.6), stoneMat);
    plinth.position.y = 0.6;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    house.add(plinth);

    const body = new THREE.Mesh(new THREE.BoxGeometry(11.6, 5.4, 7.0), plasterMat);
    body.position.y = 3.9;
    body.castShadow = true;
    body.receiveShadow = true;
    house.add(body);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(7.9, 4.4, 4), roofMat);
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.32, 1, 0.86);
    roof.position.y = 8.6;
    roof.castShadow = true;
    house.add(roof);

    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.15, 3.3, 1.15), stoneMat);
    chimney.position.set(3.2, 9.15, -1.2);
    chimney.castShadow = true;
    house.add(chimney);

    [-5.5, -2.7, 0, 2.7, 5.5].forEach((bx) => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 5.5, 0.26), timberMat);
      post.position.set(bx, 3.9, 3.55);
      house.add(post);
    });
    [1.35, 3.85, 6.4].forEach((by) => {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(11.9, 0.28, 0.26), timberMat);
      beam.position.set(0, by, 3.56);
      house.add(beam);
    });

    // Single arched oak door
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.7, 0.2), timberMat);
    door.position.set(0, 1.45, 3.54);
    house.add(door);
    const doorArch = new THREE.Mesh(
      new THREE.CylinderGeometry(0.825, 0.825, 0.2, 18, 1, false, 0, Math.PI),
      timberMat,
    );
    doorArch.rotation.x = Math.PI / 2;
    doorArch.rotation.z = Math.PI / 2;
    doorArch.position.set(0, 2.8, 3.54);
    house.add(doorArch);

    // Multiple mullioned windows with billowing open cream curtains (wave shader)
    const curtainGeo = new THREE.PlaneGeometry(0.36, 1.24, 4, 8);
    const winPositions = [
      [-3.95, 2.55],
      [3.95, 2.55],
      [-3.95, 5.1],
      [0, 5.1],
      [3.95, 5.1],
    ];
    winPositions.forEach(([wx, wy]) => {
      const pane = new THREE.Mesh(new THREE.BoxGeometry(1.45, 1.3, 0.12), windowGlassMat);
      pane.position.set(wx, wy, 3.52);
      house.add(pane);

      const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.36, 0.18), timberMat);
      vBar.position.set(wx, wy, 3.56);
      const hBar = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 0.18), timberMat);
      hBar.position.set(wx, wy, 3.56);
      house.add(vBar, hBar);

      const cLeft = new THREE.Mesh(curtainGeo, curtainMat);
      cLeft.position.set(wx - 0.56, wy, 3.63);
      const cRight = new THREE.Mesh(curtainGeo, curtainMat);
      cRight.position.set(wx + 0.56, wy, 3.63);
      house.add(cLeft, cRight);
    });

    // Mature Autumn Tree on the left lawn
    const tree = new THREE.Group();
    tree.position.set(-8.6, 0, -1.8);
    worldGroup.add(tree);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.56, 4.4, 10), timberMat);
    trunk.position.y = 2.2;
    trunk.castShadow = true;
    tree.add(trunk);

    const foliageColors = [0xd46a2c, 0xe08d35, 0xb84028, 0xe5a93e];
    const blobs: [number, number, number, number][] = [
      [0, 5.2, 0, 2.35],
      [-1.55, 4.45, 0.6, 1.7],
      [1.45, 4.6, -0.5, 1.8],
      [0.2, 6.25, 0.4, 1.55],
    ];
    blobs.forEach(([bx, by, bz, br], idx) => {
      const crown = new THREE.Mesh(
        new THREE.DodecahedronGeometry(br, 2),
        new THREE.MeshStandardMaterial({
          color: foliageColors[idx % foliageColors.length],
          bumpMap: pbrGrass.bumpMap,
          bumpScale: 0.12,
          roughness: 0.86,
        }),
      );
      crown.position.set(bx, by, bz);
      crown.castShadow = true;
      tree.add(crown);
    });

    // Mailbox labeled "PM Riyaan" (brushed PBR metal)
    const mailboxGroup = new THREE.Group();
    mailboxGroup.position.set(-1.3, 0, 4.8);
    worldGroup.add(mailboxGroup);

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.2, 0.22), timberMat);
    post.position.y = 1.1;
    post.castShadow = true;
    mailboxGroup.add(post);

    const mailboxMetal = new THREE.MeshStandardMaterial({
      map: pbrMetal.map,
      bumpMap: pbrMetal.bumpMap,
      bumpScale: 0.04,
      roughnessMap: pbrMetal.roughnessMap,
      roughness: 0.36,
      metalness: 0.72,
    });
    const boxBody = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.72, 1.7), mailboxMetal);
    boxBody.position.y = 2.4;
    boxBody.castShadow = true;
    mailboxGroup.add(boxBody);

    const boxTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.59, 0.59, 1.7, 20, 1, false, 0, Math.PI),
      mailboxMetal,
    );
    boxTop.rotation.x = Math.PI / 2;
    boxTop.rotation.z = Math.PI / 2;
    boxTop.position.y = 2.76;
    mailboxGroup.add(boxTop);

    const mbLabelTex = makeLabelTexture(["PM Riyaan"], "#f6f2e9", "#17181a", {
      width: 512,
      height: 150,
      fontSize: 66,
      border: "#2a2f36",
    });
    const mbLabel = new THREE.Mesh(
      new THREE.PlaneGeometry(1.38, 0.42),
      new THREE.MeshBasicMaterial({ map: mbLabelTex }),
    );
    mbLabel.position.set(0.605, 2.42, 0);
    mbLabel.rotation.y = Math.PI / 2;
    mailboxGroup.add(mbLabel);

    const mbLabelFront = mbLabel.clone();
    mbLabelFront.position.set(0, 2.42, 0.865);
    mbLabelFront.rotation.y = 0;
    mailboxGroup.add(mbLabelFront);

    // Red mailbox flag
    const flagPivot = new THREE.Group();
    flagPivot.position.set(0.62, 2.52, -0.32);
    const flagMat = new THREE.MeshStandardMaterial({ color: 0xc9352b, roughness: 0.35, metalness: 0.25 });
    const flagStick = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.58, 0.06), flagMat);
    flagStick.position.y = 0.25;
    const flagBlade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.32), flagMat);
    flagBlade.position.set(0, 0.48, 0.14);
    flagPivot.add(flagStick, flagBlade);
    flagPivot.rotation.x = 1.45;
    mailboxGroup.add(flagPivot);

    // Steel rails curving toward the back of the house
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x7c838c,
      roughnessMap: pbrMetal.roughnessMap,
      roughness: 0.3,
      metalness: 0.88,
    });
    const railCurvePts = [
      new THREE.Vector3(-1.3, 0.06, 5.2),
      new THREE.Vector3(-3.8, 0.06, 3.8),
      new THREE.Vector3(-6.2, 0.06, -0.6),
      new THREE.Vector3(-7.0, 0.06, -7.8),
      new THREE.Vector3(-4.2, 0.06, -14.0),
    ];
    const railCurve = new THREE.CatmullRomCurve3(railCurvePts);
    [-0.52, 0.52].forEach((offset) => {
      const shifted = railCurvePts.map((p) => new THREE.Vector3(p.x + offset, p.y, p.z));
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(shifted), 40, 0.045, 8, false),
        railMat,
      );
      worldGroup.add(tube);
    });
    for (let i = 0; i < 16; i++) {
      const t = i / 15;
      const pt = railCurve.getPoint(t);
      const tan = railCurve.getTangent(t);
      const tie = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.05, 0.18), timberMat);
      tie.position.set(pt.x, 0.03, pt.z);
      tie.rotation.y = Math.atan2(tan.x, tan.z);
      worldGroup.add(tie);
    }

    // Big Red Cart labeled "Pigeon Messaged Me!" (painted PBR crimson wood)
    const cart = new THREE.Group();
    cart.position.set(-1.3, 0.18, 5.15);
    worldGroup.add(cart);

    const redCartMat = new THREE.MeshStandardMaterial({
      map: pbrRedWood.map,
      bumpMap: pbrRedWood.bumpMap,
      bumpScale: 0.14,
      roughnessMap: pbrRedWood.roughnessMap,
      roughness: 0.58,
      metalness: 0.1,
    });
    const cartBase = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.92, 1.5), redCartMat);
    cartBase.position.y = 0.62;
    cartBase.castShadow = true;
    cartBase.receiveShadow = true;
    cart.add(cartBase);

    const wheelGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.12, 16);
    [
      [-0.78, 0.18, 0.58],
      [0.78, 0.18, 0.58],
      [-0.78, 0.18, -0.58],
      [0.78, 0.18, -0.58],
    ].forEach(([wx, wy, wz]) => {
      const w = new THREE.Mesh(wheelGeo, mailboxMetal);
      w.rotation.x = Math.PI / 2;
      w.position.set(wx, wy, wz);
      cart.add(w);
    });

    const cartLabelTex = makeLabelTexture(["Pigeon", "Messaged Me!"], "#fbf7ee", "#a1201a", {
      width: 512,
      height: 196,
      fontSize: 56,
      border: "#a1201a",
    });
    const cartSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.76, 0.66),
      new THREE.MeshBasicMaterial({ map: cartLabelTex }),
    );
    cartSign.position.set(0, 0.62, 0.765);
    cart.add(cartSign);

    const pileOffsets: [number, number, number, number, number][] = [
      [-0.45, 1.15, -0.1, 0.2, 0.4],
      [0.35, 1.18, 0.15, -0.3, -0.8],
      [-0.1, 1.24, 0.05, 0.15, 1.1],
      [0.52, 1.12, -0.22, -0.22, 0.2],
      [-0.58, 1.12, 0.24, 0.28, -0.5],
      [0.12, 1.28, -0.12, -0.15, 2.3],
      [-0.28, 1.2, 0.28, 0.12, -1.6],
    ];
    pileOffsets.forEach(([px, py, pz, rx, ry], idx) => {
      const p = buildSmallParkedPlane(pbrPaper, idx % 2 === 0 ? 0xf8f4ec : 0xebe3d3);
      p.position.set(px, py, pz);
      p.rotation.set(rx, ry, (idx % 3 - 1) * 0.22);
      cart.add(p);
    });

    // Falling Autumn Leaves
    const leafGeo = new THREE.PlaneGeometry(0.28, 0.18);
    const leafColors = [0xd45a28, 0xe89a35, 0xb83825, 0xeac04a];
    const leaves: {
      mesh: THREE.Mesh;
      speed: number;
      drift: number;
      spin: number;
      phase: number;
    }[] = [];

    for (let i = 0; i < 72; i++) {
      const m = new THREE.Mesh(
        leafGeo,
        new THREE.MeshStandardMaterial({
          color: leafColors[i % leafColors.length],
          roughness: 0.78,
          side: THREE.DoubleSide,
        }),
      );
      m.position.set(
        (Math.random() - 0.5) * 32,
        Math.random() * 16 + 0.5,
        -Math.random() * 34 + 6,
      );
      m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      scene.add(m);
      leaves.push({
        mesh: m,
        speed: 0.7 + Math.random() * 0.9,
        drift: 0.5 + Math.random() * 1.1,
        spin: 1.2 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Chalk trajectory line behind the plane
    const trailMax = 160;
    const trailPositions = new Float32Array(trailMax * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPositions, 3));
    trailGeo.setDrawRange(0, 0);
    const trailLine = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({ color: 0xfff7e6, transparent: true, opacity: 0.55 }),
    );
    scene.add(trailLine);
    let trailCount = 0;

    // Player foldable paper plane (PBR cotton grain)
    const plane = buildFoldablePlane(pbrPaper);
    plane.root.position.set(0, 0.25, 0);
    scene.add(plane.root);

    const mailboxWorld = new THREE.Vector3(-1.3, 0.85, -19.2);
    const cartLandWorld = new THREE.Vector3(-1.3, -0.22, -18.85);

    const audio = createAudioKit();

    let animRunning = false;
    let startedAt = 0;
    let currentPhase: Phase = "desk";
    let whooshed = false;
    let bonked = false;
    let stamped = false;
    let done = false;
    let rafId = 0;

    const setPhaseSafe = (next: Phase) => {
      if (currentPhase !== next) {
        currentPhase = next;
        setPhase(next);
      }
    };

    const startFlight = () => {
      if (animRunning) return;
      animRunning = true;
      startedAt = performance.now();
      trailCount = 0;
      trailGeo.setDrawRange(0, 0);
      audio.fold();
      setPhaseSafe("fold");
    };
    startFlightRef.current = startFlight;

    const lastPos = new THREE.Vector3();
    const tmpPos = new THREE.Vector3();
    const tmpLook = new THREE.Vector3();

    let lastTime = performance.now();
    const renderFrame = () => {
      if (composer) composer.render();
      else renderer.render(scene, camera);
    };

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      const now = performance.now();
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;
      const tGlobal = now * 0.001;

      // Update GLSL shader uniforms (volumetric clouds, grass waves, curtain billows, grain)
      skyMat.uniforms.uTime.value = tGlobal;
      cloudMat.uniforms.uTime.value = tGlobal;
      grassMat.uniforms.uTime.value = tGlobal;
      curtainMat.uniforms.uTime.value = tGlobal;
      if (cinemaPass) cinemaPass.uniforms.uTime.value = tGlobal;

      // Keep sky/cloud domes centered on camera so horizon never clips
      skyDome.position.copy(camera.position);
      cloudDome.position.copy(camera.position);

      for (const l of leaves) {
        l.mesh.position.y -= l.speed * dt;
        l.mesh.position.x += Math.sin(tGlobal * 1.1 + l.phase) * l.drift * dt;
        l.mesh.rotation.x += l.spin * dt * 0.6;
        l.mesh.rotation.y += l.spin * dt * 0.45;
        if (l.mesh.position.y < -1.5) {
          l.mesh.position.y = 14 + Math.random() * 4;
          l.mesh.position.x = (Math.random() - 0.5) * 32;
        }
      }

      if (!animRunning) {
        renderFrame();
        return;
      }

      const elapsed = (now - startedAt) * 0.001;

      if (elapsed < 1.25) {
        const f = Math.min(1, elapsed / 1.05);
        plane.setFold(f);
        plane.root.position.set(0, 0.25 + f * 0.8, 0);
        plane.root.rotation.set(f * 0.14, 0, 0);
        camera.position.lerp(new THREE.Vector3(0, 1.55, 2.55), 0.1);
        camera.lookAt(0, 0.95, -2.5);

        skyMat.uniforms.uReveal.value = 0;
        cloudMat.uniforms.uReveal.value = 0;
        if (cinemaPass) {
          cinemaPass.uniforms.uBlurStrength.value = 0;
          cinemaPass.uniforms.uGradeMix.value = 0;
        }
      } else if (elapsed < 3.45) {
        // Phase A: Golden Ratio Spiral Ascent + Atmospheric Scattering Reveal + Radial Motion Blur
        setPhaseSafe("golden");
        if (!whooshed) {
          whooshed = true;
          audio.whoosh();
        }
        const u = Math.min(1, (elapsed - 1.25) / 2.2);
        const bgBlend = Math.min(1, u * 1.35);
        skyMat.uniforms.uReveal.value = bgBlend;
        cloudMat.uniforms.uReveal.value = bgBlend;
        (scene.fog as THREE.FogExp2).color.lerpColors(darkBg, autumnFogColor, bgBlend);
        (scene.fog as THREE.FogExp2).density = 0.012 - bgBlend * 0.003;

        if (cinemaPass) {
          cinemaPass.uniforms.uBlurStrength.value = Math.sin(u * Math.PI) * 0.042;
          cinemaPass.uniforms.uGradeMix.value = bgBlend;
        }

        const theta = u * Math.PI * 1.55;
        const r = 0.65 * Math.exp(SPIRAL_B * theta * 0.82);
        lastPos.copy(plane.root.position);
        plane.root.position.set(
          Math.sin(theta) * r * 0.9,
          1.1 + u * 5.2 + Math.cos(theta) * 0.55,
          -u * 9.5,
        );
        const dir = tmpPos.copy(plane.root.position).sub(lastPos);
        if (dir.lengthSq() > 1e-6) {
          plane.root.lookAt(tmpLook.copy(plane.root.position).add(dir));
        }
        plane.root.rotateZ(Math.sin(theta) * -0.42);

        camera.position.lerp(
          new THREE.Vector3(
            plane.root.position.x * 0.82,
            plane.root.position.y + 0.52,
            plane.root.position.z + 2.35,
          ),
          0.16,
        );
        camera.lookAt(
          plane.root.position.x * 0.95,
          plane.root.position.y + 0.1,
          plane.root.position.z - 5.5,
        );

        if (trailCount < trailMax) {
          const i3 = trailCount * 3;
          trailPositions[i3] = plane.root.position.x;
          trailPositions[i3 + 1] = plane.root.position.y;
          trailPositions[i3 + 2] = plane.root.position.z;
          trailCount += 1;
          trailGeo.setDrawRange(0, trailCount);
          (trailGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
        }
      } else if (elapsed < 6.05) {
        // Phase B: cos(y) Wind Weave + fading motion blur into razor-sharp approach
        setPhaseSafe("weave");
        const u = Math.min(1, (elapsed - 3.45) / 2.6);
        skyMat.uniforms.uReveal.value = 1;
        cloudMat.uniforms.uReveal.value = 1;
        if (cinemaPass) {
          cinemaPass.uniforms.uBlurStrength.value = (1 - u * u) * 0.036;
          cinemaPass.uniforms.uGradeMix.value = 1;
        }

        const yVal = 6.3 - u * 5.25;
        const amp = 2.9 * (1 - u * 0.72);
        const xVal = Math.cos(yVal * 2.05) * amp - u * 1.15;
        const zVal = -9.5 - u * 9.4;

        lastPos.copy(plane.root.position);
        plane.root.position.set(xVal, yVal, zVal);

        const dir = tmpPos.copy(plane.root.position).sub(lastPos);
        if (dir.lengthSq() > 1e-6) {
          plane.root.lookAt(tmpLook.copy(plane.root.position).add(dir));
        }
        plane.root.rotateZ(Math.sin(yVal * 2.05) * 0.55);

        const camPull = Math.pow(u, 1.8);
        camera.position.lerp(
          new THREE.Vector3(
            plane.root.position.x * (1 - camPull) + 2.6 * camPull,
            plane.root.position.y + 0.55 + camPull * 1.6,
            plane.root.position.z + 2.4 + camPull * 5.2,
          ),
          0.14,
        );
        camera.lookAt(
          THREE.MathUtils.lerp(plane.root.position.x, -0.6, camPull),
          THREE.MathUtils.lerp(plane.root.position.y, 1.15, camPull),
          THREE.MathUtils.lerp(plane.root.position.z - 5, -24, camPull),
        );

        if (trailCount < trailMax) {
          const i3 = trailCount * 3;
          trailPositions[i3] = plane.root.position.x;
          trailPositions[i3 + 1] = plane.root.position.y;
          trailPositions[i3 + 2] = plane.root.position.z;
          trailCount += 1;
          trailGeo.setDrawRange(0, trailCount);
          (trailGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
        }
      } else if (elapsed < 7.05) {
        // Scene 3: Mailbox impact (razor sharp, zero motion blur)
        setPhaseSafe("impact");
        if (!bonked) {
          bonked = true;
          audio.bonk();
        }
        if (cinemaPass) {
          cinemaPass.uniforms.uBlurStrength.value = 0;
          cinemaPass.uniforms.uGradeMix.value = 1;
        }

        const u = Math.min(1, (elapsed - 6.05) / 1.0);
        mailboxGroup.rotation.z = Math.sin(u * Math.PI * 5) * 0.08 * (1 - u);
        flagPivot.rotation.x = THREE.MathUtils.lerp(1.45, 0.0, Math.min(1, u * 3.5));

        plane.root.position.lerpVectors(mailboxWorld, cartLandWorld, u * u);
        plane.root.position.y += Math.sin(u * Math.PI) * 0.55;
        plane.root.rotation.set(-0.2 + u * 1.2, u * 1.6, u * 0.9);

        camera.position.lerp(new THREE.Vector3(2.4, 2.35, -12.6), 0.08);
        camera.lookAt(-1.1, 0.45, -19.8);
      } else {
        // Scene 4: Settle in red cart + calendar stamp
        setPhaseSafe("cart");
        if (!stamped) {
          stamped = true;
          audio.stamp();
        }
        if (cinemaPass) {
          cinemaPass.uniforms.uBlurStrength.value = 0;
          cinemaPass.uniforms.uGradeMix.value = 1;
        }
        camera.position.lerp(new THREE.Vector3(2.1, 2.15, -12.8), 0.06);
        camera.lookAt(-1.15, 0.25, -19.1);

        if (elapsed > 9.35 && !done) {
          done = true;
          finishAndScroll(true);
        }
      }

      renderFrame();
    };

    tick();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      audio.dispose();
      pbrSets.forEach((s) => s.dispose());
      envTarget?.dispose();
      pmrem?.dispose();
      composer?.dispose();
      renderer.dispose();
      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
        const mat = (obj as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    };
  }, [open]);

  const gogglesActive = phase === "golden" || phase === "weave";
  const phaseLabel =
    phase === "desk"
      ? "Scene 01 · Compose"
      : phase === "fold"
        ? "Folding dart…"
        : phase === "golden"
          ? "Ascent · Golden Ratio Spiral"
          : phase === "weave"
            ? "Crosswind · cos(y) Trajectory"
            : phase === "impact"
              ? "Mailbox · PM Riyaan"
              : "Received · Weekend Rail Cart";

  return (
    <>
      <div className="pp-replay-bar">
        <button type="button" className="pp-replay-link" onClick={openReplay}>
          Replay paper plane <span aria-hidden="true">↺</span>
        </button>
      </div>

      {open && (
        <div
          className="pp-overlay"
          data-closing={closing ? "true" : "false"}
          role="dialog"
          aria-modal="true"
          aria-label="Paper plane contact intro"
        >
          <canvas ref={canvasRef} className="pp-canvas" />

          <div className="pp-topbar">
            <span className="pp-phase-pill">{phaseLabel}</span>
            <button
              type="button"
              className="pp-skip-btn"
              onClick={() => finishAndScroll(true)}
            >
              Skip →
            </button>
          </div>

          <div className="pp-desk-stage" data-hidden={phase !== "desk" ? "true" : "false"}>
            <article className="pp-sheet">
              <div className="pp-sheet-meta">
                <span>Incoming Note</span>
                <span>Air Mail · HK</span>
              </div>
              <h2 className="pp-sheet-word">{dispatch.word}</h2>
              <p className="pp-sheet-monologue">{dispatch.monologue}</p>
              <div className="pp-sheet-footer">
                <span className="pp-sheet-signoff">{dispatch.signoff}</span>
                <span className="pp-sheet-emoji" aria-hidden="true">
                  {dispatch.emoji}
                </span>
              </div>
            </article>

            <div className="pp-actions">
              <button
                type="button"
                className="pp-send-btn"
                onClick={() => startFlightRef.current?.()}
              >
                Send It <span aria-hidden="true">→</span>
              </button>
              <button
                type="button"
                className="pp-shuffle-btn"
                onClick={() => setDispatch(pickRandomDispatch())}
              >
                New note ↻
              </button>
            </div>
          </div>

          <div className="pp-goggles" data-active={gogglesActive ? "true" : "false"} aria-hidden="true">
            <div className="pp-goggles-glare" />
            <svg
              className="pp-goggles-svg"
              viewBox="0 0 1440 900"
              preserveAspectRatio="none"
            >
              <defs>
                <radialGradient id="ppLensVignette" cx="50%" cy="50%" r="55%">
                  <stop offset="68%" stopColor="rgba(0,0,0,0)" />
                  <stop offset="100%" stopColor="rgba(10,12,16,0.52)" />
                </radialGradient>
              </defs>
              <path
                fill="rgba(14, 16, 20, 0.44)"
                fillRule="evenodd"
                d="M0 0 H1440 V900 H0 Z M80 120 Q80 45 180 45 H610 Q670 45 695 140 L720 260 L745 140 Q770 45 830 45 H1260 Q1360 45 1360 120 V680 Q1360 805 1230 810 H835 Q765 810 735 720 L720 675 L705 720 Q675 810 605 810 H210 Q80 805 80 680 Z"
              />
              <path
                fill="none"
                stroke="rgba(255, 248, 232, 0.42)"
                strokeWidth="7"
                d="M80 120 Q80 45 180 45 H610 Q670 45 695 140 L720 260 L745 140 Q770 45 830 45 H1260 Q1360 45 1360 120 V680 Q1360 805 1230 810 H835 Q765 810 735 720 L720 675 L705 720 Q675 810 605 810 H210 Q80 805 80 680 Z"
              />
              <path
                stroke="rgba(255, 248, 232, 0.3)"
                strokeWidth="2"
                fill="none"
                d="M140 160 H185 M140 160 V205 M1300 160 H1255 M1300 160 V205 M140 725 H185 M140 725 V680 M1300 725 H1255 M1300 725 V680"
              />
              <rect width="1440" height="900" fill="url(#ppLensVignette)" />
            </svg>
          </div>

          <div className="pp-flight-hud" data-active={gogglesActive ? "true" : "false"} aria-hidden="true">
            <span>{phase === "golden" ? "r = a · e^(bθ)" : "x = A · cos(k·y)"}</span>
            <span>·</span>
            <span>Lab goggles on</span>
          </div>

          <div className="pp-calendar-wrap" data-active={phase === "cart" ? "true" : "false"}>
            <div className="pp-calendar">
              <div className="pp-calendar-top">
                <span>Pigeon Rail</span>
                <span>{calendarInfo.month}</span>
              </div>
              <div className="pp-calendar-body">
                <div className="pp-calendar-date">
                  <span className="pp-calendar-day">{calendarInfo.dayNum}</span>
                  <span className="pp-calendar-weekday">{calendarInfo.weekday} · Final Hour</span>
                </div>
                <span className="pp-calendar-stamp">Received ✓</span>
                <p className="pp-calendar-note">
                  Landed in <strong>Pigeon Messaged Me!</strong> {calendarInfo.countdown}.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
