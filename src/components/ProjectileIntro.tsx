import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * Fixed GitHub Dark / IDE slate palette — intentionally unaffected by
 * the site's light/dark theme toggle.
 */
const PALETTE = {
  bg: 0x0d1117,
  fog: 0x0d1117,
  floor: 0x10151c,
  gridMajor: 0x30363d,
  gridMinor: 0x1c2128,
  axisX: 0x58a6ff, // Steel blue (Range)
  axisY: 0x3fb950, // Terminal green (Height)
  targetMark: 0xd29922, // Warm amber (Target & Angle)
  pad: 0x21262d,
  padEdge: 0x58a6ff,
  woodDark: 0x4b3322,
  woodMid: 0x6f4a2e,
  woodLight: 0x8d613e,
  steel: 0x6e7681,
  steelDark: 0x2d333b,
  rope: 0x58a6ff,
  bumper: 0xd29922,
  apex: 0x3fb950,
  vacLine: 0x58a6ff,
  dragLine: 0xe6edf3,
};

// Physics constants (bowling ball at sea level)
const G = 9.81;
const INTRO_SEEN_KEY = "riyaan-projectile-intro-seen";
const V0 = 16.8; // m/s (lands right around the 28m target near 45°!)
const LAUNCH_Y = 2.0; // m above ground
const BALL_MASS = 6.35; // kg (~14 lb bowling ball)
const BALL_RADIUS = 0.109; // m (regulation radius)
const AIR_DENSITY = 1.225; // kg/m^3
const DRAG_CD = 0.47; // smooth sphere
const DRAG_K = (0.5 * AIR_DENSITY * DRAG_CD * Math.PI * BALL_RADIUS * BALL_RADIUS) / BALL_MASS;

interface TrajectoryStats {
  thetaDeg: number;
  maxH: number;
  apexX: number;
  rangeVac: number;
  flightTime: number;
  rangeDrag: number;
  vacPoints: THREE.Vector3[];
  dragPoints: THREE.Vector3[];
}

function computeTrajectory(thetaDeg: number): TrajectoryStats {
  const rad = (thetaDeg * Math.PI) / 180;
  const vx0 = V0 * Math.cos(rad);
  const vy0 = V0 * Math.sin(rad);

  const tApex = vy0 / G;
  const maxH = LAUNCH_Y + (vy0 * vy0) / (2 * G);
  const apexX = vx0 * tApex;
  const flightTime = (vy0 + Math.sqrt(vy0 * vy0 + 2 * G * LAUNCH_Y)) / G;
  const rangeVac = vx0 * flightTime;

  const vacPoints: THREE.Vector3[] = [];
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * flightTime;
    const x = vx0 * t;
    const y = Math.max(0, LAUNCH_Y + vy0 * t - 0.5 * G * t * t);
    vacPoints.push(new THREE.Vector3(x, y, 0));
  }

  // Quadratic air drag trajectory via RK4 integration
  const dragPoints: THREE.Vector3[] = [];
  let x = 0;
  let y = LAUNCH_Y;
  let vx = vx0;
  let vy = vy0;
  const dt = 0.04;

  const deriv = (cvx: number, cvy: number) => {
    const speed = Math.hypot(cvx, cvy);
    return {
      ax: -DRAG_K * speed * cvx,
      ay: -G - DRAG_K * speed * cvy,
    };
  };

  dragPoints.push(new THREE.Vector3(x, y, 0));
  for (let i = 0; i < 160 && y > 0; i++) {
    const k1 = deriv(vx, vy);
    const k2 = deriv(vx + 0.5 * dt * k1.ax, vy + 0.5 * dt * k1.ay);
    const k3 = deriv(vx + 0.5 * dt * k2.ax, vy + 0.5 * dt * k2.ay);
    const k4 = deriv(vx + dt * k3.ax, vy + dt * k3.ay);

    const dvx = (dt / 6) * (k1.ax + 2 * k2.ax + 2 * k3.ax + k4.ax);
    const dvy = (dt / 6) * (k1.ay + 2 * k2.ay + 2 * k3.ay + k4.ay);

    x += (vx + 0.5 * dvx) * dt;
    y += (vy + 0.5 * dvy) * dt;
    vx += dvx;
    vy += dvy;

    dragPoints.push(new THREE.Vector3(x, Math.max(0, y), 0));
  }

  return {
    thetaDeg,
    maxH,
    apexX,
    rangeVac,
    flightTime,
    rangeDrag: x,
    vacPoints,
    dragPoints,
  };
}

function drawLabelCanvas(
  canvas: HTMLCanvasElement,
  text: string,
  color: string,
  accentBorder = "#30363d",
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  ctx.font = "600 54px -apple-system, BlinkMacSystemFont, 'Segoe UI', ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const metrics = ctx.measureText(text);
  const padX = 40;
  const boxW = Math.min(w - 16, Math.max(180, metrics.width + padX * 2));
  const boxH = 92;
  const boxX = (w - boxW) / 2;
  const boxY = (h - boxH) / 2;

  ctx.fillStyle = "rgba(13, 17, 23, 0.92)";
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 16);
  ctx.fill();

  ctx.strokeStyle = accentBorder;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, h / 2 + 2);
}

function makeLabelSprite(text: string, color: string, accentBorder?: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 144;
  drawLabelCanvas(canvas, text, color, accentBorder);
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.4, 0.68, 1);
  return sprite;
}

function updateLabelSprite(sprite: THREE.Sprite, text: string, color: string, accentBorder?: string) {
  const mat = sprite.material as THREE.SpriteMaterial;
  const tex = mat.map as THREE.CanvasTexture;
  const canvas = tex.image as HTMLCanvasElement;
  drawLabelCanvas(canvas, text, color, accentBorder);
  tex.needsUpdate = true;
}

function createBowlingBallTextures(): {
  colorMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 512;

  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cCtx = colorCanvas.getContext("2d")!;

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext("2d")!;

  cCtx.fillStyle = "#0b1220";
  cCtx.fillRect(0, 0, w, h);

  rCtx.fillStyle = "#1a1a1a";
  rCtx.fillRect(0, 0, w, h);

  const bands = [
    { color: "rgba(88, 166, 255, 0.42)", amp: 68, freq: 2.0, phase: 0.4, width: 42 },
    { color: "rgba(63, 185, 80, 0.28)", amp: 54, freq: 3.0, phase: 1.9, width: 26 },
    { color: "rgba(188, 140, 255, 0.22)", amp: 80, freq: 1.0, phase: 3.1, width: 52 },
    { color: "rgba(121, 192, 255, 0.35)", amp: 44, freq: 4.0, phase: 0.8, width: 18 },
    { color: "rgba(230, 237, 243, 0.14)", amp: 62, freq: 2.5, phase: 2.6, width: 14 },
  ];

  for (const b of bands) {
    cCtx.strokeStyle = b.color;
    cCtx.lineWidth = b.width;
    cCtx.lineCap = "round";
    cCtx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const u = (x / w) * Math.PI * 2;
      const y = h * 0.5 + Math.sin(u * b.freq + b.phase) * b.amp + Math.cos(u * (b.freq + 1) - b.phase) * (b.amp * 0.35);
      if (x === 0) cCtx.moveTo(x, y);
      else cCtx.lineTo(x, y);
    }
    cCtx.stroke();
  }

  for (let i = 0; i < 650; i++) {
    const sx = Math.random() * w;
    const sy = Math.random() * h;
    const sr = 0.6 + Math.random() * 1.4;
    cCtx.fillStyle = i % 3 === 0 ? "rgba(88, 166, 255, 0.45)" : "rgba(230, 237, 243, 0.25)";
    cCtx.beginPath();
    cCtx.arc(sx, sy, sr, 0, Math.PI * 2);
    cCtx.fill();
  }

  const holes = [
    { x: w * 0.485, y: h * 0.37, r: 17, ring: "#58a6ff" },
    { x: w * 0.535, y: h * 0.37, r: 17, ring: "#58a6ff" },
    { x: w * 0.51, y: h * 0.52, r: 22, ring: "#3fb950" },
  ];

  for (const hole of holes) {
    cCtx.strokeStyle = hole.ring;
    cCtx.lineWidth = 4;
    cCtx.beginPath();
    cCtx.arc(hole.x, hole.y, hole.r + 3, 0, Math.PI * 2);
    cCtx.stroke();

    cCtx.fillStyle = "#030508";
    cCtx.beginPath();
    cCtx.arc(hole.x, hole.y, hole.r, 0, Math.PI * 2);
    cCtx.fill();

    rCtx.fillStyle = "#e8e8e8";
    rCtx.beginPath();
    rCtx.arc(hole.x, hole.y, hole.r + 2, 0, Math.PI * 2);
    rCtx.fill();
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 4;
  colorMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  return { colorMap, roughnessMap };
}

function buildBowlingBall(): {
  mesh: THREE.Mesh;
  dispose: () => void;
} {
  const { colorMap, roughnessMap } = createBowlingBallTextures();
  const geometry = new THREE.SphereGeometry(0.42, 48, 36);
  const material = new THREE.MeshPhysicalMaterial({
    map: colorMap,
    roughnessMap,
    roughness: 0.14,
    metalness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 1.0,
    envMapIntensity: 1.4,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.set(0.25, -0.35, 0.15);

  return {
    mesh,
    dispose: () => {
      geometry.dispose();
      material.dispose();
      colorMap.dispose();
      roughnessMap.dispose();
    },
  };
}

function buildSpokedWheel(radius: number, thickness: number): THREE.Group {
  const wheel = new THREE.Group();
  const rimMat = new THREE.MeshStandardMaterial({ color: PALETTE.steelDark, roughness: 0.4, metalness: 0.72 });
  const woodMat = new THREE.MeshStandardMaterial({ color: PALETTE.woodDark, roughness: 0.8, metalness: 0.1 });

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, thickness, 24), rimMat);
  rim.rotation.x = Math.PI / 2;
  wheel.add(rim);

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.78, radius * 0.78, thickness + 0.02, 20), woodMat);
  disc.rotation.x = Math.PI / 2;
  wheel.add(disc);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.24, radius * 0.24, thickness + 0.09, 16),
    new THREE.MeshStandardMaterial({ color: PALETTE.steel, roughness: 0.3, metalness: 0.82 }),
  );
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);

  const spokeGeo = new THREE.BoxGeometry(radius * 1.62, 0.08, thickness + 0.04);
  const spokeMat = new THREE.MeshStandardMaterial({ color: PALETTE.woodLight, roughness: 0.68 });
  for (let i = 0; i < 2; i++) {
    const spoke = new THREE.Mesh(spokeGeo, spokeMat);
    spoke.rotation.z = (i * Math.PI) / 2;
    wheel.add(spoke);
  }
  return wheel;
}

function buildCatapult(): {
  root: THREE.Group;
  armPivot: THREE.Group;
  cradleTip: THREE.Object3D;
  updateRopes: () => void;
} {
  const root = new THREE.Group();

  const woodDarkMat = new THREE.MeshStandardMaterial({ color: PALETTE.woodDark, roughness: 0.8, metalness: 0.08 });
  const woodMidMat = new THREE.MeshStandardMaterial({ color: PALETTE.woodMid, roughness: 0.74, metalness: 0.08 });
  const woodLightMat = new THREE.MeshStandardMaterial({ color: PALETTE.woodLight, roughness: 0.68, metalness: 0.08 });
  const steelMat = new THREE.MeshStandardMaterial({ color: PALETTE.steel, roughness: 0.32, metalness: 0.85 });
  const steelDarkMat = new THREE.MeshStandardMaterial({ color: PALETTE.steelDark, roughness: 0.42, metalness: 0.75 });
  const bumperMat = new THREE.MeshStandardMaterial({ color: PALETTE.bumper, roughness: 0.48, metalness: 0.25 });

  const wheelR = 0.42;
  const chassisY = wheelR + 0.08;

  const railGeo = new THREE.BoxGeometry(3.2, 0.24, 0.26);
  const railL = new THREE.Mesh(railGeo, woodDarkMat);
  railL.position.set(0, chassisY, -0.78);
  const railR = railL.clone();
  railR.position.z = 0.78;
  root.add(railL, railR);

  const crossGeo = new THREE.BoxGeometry(0.28, 0.2, 1.82);
  for (const xPos of [-1.25, 0, 1.25]) {
    const beam = new THREE.Mesh(crossGeo, woodMidMat);
    beam.position.set(xPos, chassisY + 0.02, 0);
    root.add(beam);
  }

  const bracketGeo = new THREE.BoxGeometry(0.38, 0.3, 0.32);
  for (const xPos of [-1.42, 1.42]) {
    for (const zPos of [-0.78, 0.78]) {
      const b = new THREE.Mesh(bracketGeo, steelDarkMat);
      b.position.set(xPos, chassisY, zPos);
      root.add(b);
    }
  }

  const wheelCoords: [number, number][] = [
    [-1.12, -1.04],
    [1.12, -1.04],
    [-1.12, 1.04],
    [1.12, 1.04],
  ];
  for (const [wx, wz] of wheelCoords) {
    const w = buildSpokedWheel(wheelR, 0.2);
    w.position.set(wx, wheelR, wz);
    root.add(w);
  }

  const uprightGeo = new THREE.BoxGeometry(0.22, 1.55, 0.22);
  const pivotX = 0.15;
  const pivotY = chassisY + 1.18;

  for (const zPos of [-0.72, 0.72]) {
    const frontStrut = new THREE.Mesh(uprightGeo, woodMidMat);
    frontStrut.position.set(pivotX + 0.44, chassisY + 0.62, zPos);
    frontStrut.rotation.z = 0.48;
    root.add(frontStrut);

    const rearStrut = new THREE.Mesh(uprightGeo, woodDarkMat);
    rearStrut.position.set(pivotX - 0.44, chassisY + 0.62, zPos);
    rearStrut.rotation.z = -0.48;
    root.add(rearStrut);

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.26), steelMat);
    plate.position.set(pivotX, pivotY, zPos);
    root.add(plate);
  }

  const stopBar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 1.66), bumperMat);
  stopBar.position.set(pivotX + 0.56, pivotY + 0.22, 0);
  root.add(stopBar);

  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.92, 20), steelDarkMat);
  axle.rotation.x = Math.PI / 2;
  axle.position.set(pivotX, pivotY, 0);
  root.add(axle);

  const coilMat = new THREE.MeshStandardMaterial({
    color: PALETTE.rope,
    roughness: 0.4,
    metalness: 0.3,
    emissive: 0x123055,
    emissiveIntensity: 0.35,
  });
  for (let i = -3; i <= 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.032, 10, 20), coilMat);
    ring.position.set(pivotX, pivotY, i * 0.085);
    root.add(ring);
  }

  const armPivot = new THREE.Group();
  armPivot.position.set(pivotX, pivotY, 0);
  root.add(armPivot);

  const armLength = 2.65;
  const armBeam = new THREE.Mesh(new THREE.BoxGeometry(armLength, 0.19, 0.24), woodLightMat);
  armBeam.position.set(-armLength * 0.5 + 0.25, 0, 0);
  armPivot.add(armBeam);

  for (const bx of [-0.45, -1.25, -2.0]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.23, 0.28), steelDarkMat);
    band.position.set(bx, 0, 0);
    armPivot.add(band);
  }

  const cupGroup = new THREE.Group();
  cupGroup.position.set(-armLength + 0.32, 0.12, 0);
  armPivot.add(cupGroup);

  const cupBase = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.32, 0.16, 24), steelMat);
  cupGroup.add(cupBase);

  const cupRim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.055, 12, 28), steelDarkMat);
  cupRim.rotation.x = Math.PI / 2;
  cupRim.position.y = 0.09;
  cupGroup.add(cupRim);

  const cradleTip = new THREE.Object3D();
  cradleTip.position.set(0, 0.44, 0);
  cupGroup.add(cradleTip);

  const ropeMat = new THREE.LineBasicMaterial({ color: PALETTE.rope });
  const makeRope = () => {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    return new THREE.Line(geo, ropeMat);
  };
  const ropeL = makeRope();
  const ropeR = makeRope();
  root.add(ropeL, ropeR);

  const armAnchorLocalL = new THREE.Vector3(-1.35, 0.05, -0.15);
  const armAnchorLocalR = new THREE.Vector3(-1.35, 0.05, 0.15);
  const frameAnchorL = new THREE.Vector3(1.18, chassisY + 0.12, -0.78);
  const frameAnchorR = new THREE.Vector3(1.18, chassisY + 0.12, 0.78);

  const tempL = new THREE.Vector3();
  const tempR = new THREE.Vector3();

  const updateRopes = () => {
    armPivot.updateMatrixWorld(true);
    tempL.copy(armAnchorLocalL);
    tempR.copy(armAnchorLocalR);
    armPivot.localToWorld(tempL);
    armPivot.localToWorld(tempR);
    root.worldToLocal(tempL);
    root.worldToLocal(tempR);

    (ropeL.geometry.getAttribute("position") as THREE.BufferAttribute).setXYZ(0, frameAnchorL.x, frameAnchorL.y, frameAnchorL.z);
    (ropeL.geometry.getAttribute("position") as THREE.BufferAttribute).setXYZ(1, tempL.x, tempL.y, tempL.z);
    ropeL.geometry.getAttribute("position").needsUpdate = true;

    (ropeR.geometry.getAttribute("position") as THREE.BufferAttribute).setXYZ(0, frameAnchorR.x, frameAnchorR.y, frameAnchorR.z);
    (ropeR.geometry.getAttribute("position") as THREE.BufferAttribute).setXYZ(1, tempR.x, tempR.y, tempR.z);
    ropeR.geometry.getAttribute("position").needsUpdate = true;
  };

  armPivot.rotation.z = 0.24;
  updateRopes();

  return { root, armPivot, cradleTip, updateRopes };
}

function createGlassMuralTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 576;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  // Base GitHub Dark slate gradient
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.5, w * 0.65);
  grad.addColorStop(0, "#1c2533");
  grad.addColorStop(0.55, "#11161f");
  grad.addColorStop(1, "#0d1117");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle engineering grid
  ctx.strokeStyle = "rgba(48, 54, 61, 0.48)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= w; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y <= h; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Torus-knot inspired glowing ribbons (#58a6ff and #3fb950)
  ctx.save();
  ctx.translate(w * 0.5, h * 0.5);
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass === 0 ? "rgba(88, 166, 255, 0.55)" : "rgba(63, 185, 80, 0.42)";
    ctx.lineWidth = pass === 0 ? 18 : 10;
    ctx.beginPath();
    for (let i = 0; i <= 180; i++) {
      const t = (i / 180) * Math.PI * 2;
      const r = 135 + 48 * Math.cos(3 * t + pass * 1.1);
      const px = r * Math.cos(2 * t);
      const py = r * Math.sin(2 * t) * 0.78;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();

  // Frosted central glass emblem ring
  ctx.strokeStyle = "rgba(230, 237, 243, 0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.48, 118, 0, Math.PI * 2);
  ctx.stroke();

  // PR monogram
  ctx.fillStyle = "#e6edf3";
  ctx.font = "700 112px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("PR", w * 0.5, h * 0.48);

  // Subtle name subtitle
  ctx.fillStyle = "rgba(139, 148, 158, 0.9)";
  ctx.font = "500 22px ui-monospace, 'Cascadia Code', monospace";
  ctx.fillText("P M Riyaan", w * 0.5, h * 0.76);

  // Crisp inner border
  ctx.strokeStyle = "rgba(88, 166, 255, 0.35)";
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, w - 36, h - 36);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createFuturisticDeckTexture(): THREE.CanvasTexture {
  const s = 512;
  const canvas = document.createElement("canvas");
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0b1017";
  ctx.fillRect(0, 0, s, s);

  // Subtle brushed metal horizontal sheen bands
  for (let y = 0; y < s; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? "rgba(88, 166, 255, 0.025)" : "rgba(255, 255, 255, 0.012)";
    ctx.fillRect(0, y, s, 4);
  }

  // Crisp tiled panel seams
  ctx.strokeStyle = "rgba(48, 54, 61, 0.72)";
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, s - 4, s - 4);
  ctx.strokeStyle = "rgba(88, 166, 255, 0.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(s / 2, 0);
  ctx.lineTo(s / 2, s);
  ctx.moveTo(0, s / 2);
  ctx.lineTo(s, s / 2);
  ctx.stroke();

  // Corner tech ticks
  ctx.fillStyle = "rgba(88, 166, 255, 0.35)";
  const tick = 10;
  ctx.fillRect(6, 6, tick, 2);
  ctx.fillRect(6, 6, 2, tick);
  ctx.fillRect(s - 6 - tick, s - 8, tick, 2);
  ctx.fillRect(s - 8, s - 6 - tick, 2, tick);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 7);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function playGlassCrackSound() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const len = Math.floor(ctx.sampleRate * 0.24);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.055));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1800;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.24);
    noise.connect(hp).connect(gain).connect(ctx.destination);
    noise.start();
    window.setTimeout(() => {
      try { ctx.close(); } catch {}
    }, 500);
  } catch {}
}

function playBlinkCloseSound() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(42, ctx.currentTime + 0.22);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.24, ctx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.3);
    window.setTimeout(() => {
      try { ctx.close(); } catch {}
    }, 500);
  } catch {}
}

type IntroPhase = "aim" | "panning" | "ready" | "flight" | "impact";
type FlightEq = "forces" | "drag" | "apex" | null;
type EyelidState = "open" | "closed" | "black-open";

function canFitFullTrajectory(): boolean {
  if (typeof window === "undefined") return true;
  const w = window.innerWidth;
  const h = window.innerHeight;
  return w >= 768 && h >= 420;
}

export default function ProjectileIntro() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mathCardRef = useRef<HTMLElement | null>(null);
  const flightEqRef = useRef<HTMLElement | null>(null);
  const angleRef = useRef(42);
  const fireSignalRef = useRef(0);
  const launchSignalRef = useRef(0);
  const sceneResetSignalRef = useRef(0);
  const phaseRef = useRef<IntroPhase>("aim");
  const panProgressRef = useRef(0);
  const camControlRef = useRef({
    yaw: 0,
    pitch: 0,
    panX: 0,
    panY: 0,
    targetYaw: 0,
    targetPitch: 0,
    targetPanX: 0,
    targetPanY: 0,
    hoverX: 0,
    hoverY: 0,
  });
  const grabRef = useRef<{
    x: number;
    y: number;
    yaw: number;
    pitch: number;
    panX: number;
    panY: number;
  } | null>(null);

  const [entered, setEntered] = useState(true);
  const [desktopOk, setDesktopOk] = useState(true);
  const [rendererFailed, setRendererFailed] = useState(false);
  const [phase, setPhase] = useState<IntroPhase>("aim");
  const [angleDeg, setAngleDeg] = useState(42);
  const [isDragging, setIsDragging] = useState(false);
  const [typedStep, setTypedStep] = useState(0);
  const [flightEq, setFlightEq] = useState<FlightEq>(null);
  const [stuckGlass, setStuckGlass] = useState(false);
  const [damageActive, setDamageActive] = useState(false);
  const [eyelidState, setEyelidState] = useState<EyelidState>("open");
  const [blackVoid, setBlackVoid] = useState(false);
  const [rippleActive, setRippleActive] = useState(false);
  const [fadeOut, setFadeOut] = useState(false);

  const stats = useMemo(() => computeTrajectory(angleDeg), [angleDeg]);

  const hasCheckedGateRef = useRef(false);

  const markIntroSeen = () => {
    try {
      window.localStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {
      // Storage can be disabled in private contexts.
    }
  };

  const finishIntro = (persistSeen = true) => {
    grabRef.current = null;
    setIsDragging(false);
    setStuckGlass(false);
    setDamageActive(false);
    setBlackVoid(false);
    setEyelidState("open");
    setRippleActive(false);
    setFadeOut(false);
    if (persistSeen) markIntroSeen();
    setEntered(true);
  };

  // First-time visitors see the intro once; only explicit replay (?replay=projectile) overrides.
  // The seen flag is written when the intro actually completes or is skipped — never on mount.
  useEffect(() => {
    if (hasCheckedGateRef.current) return;
    hasCheckedGateRef.current = true;

    const url = new URL(window.location.href);
    const requestedReplay = url.searchParams.get("replay") === "projectile";
    if (requestedReplay) {
      url.searchParams.delete("replay");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
      setEntered(false);
      return;
    }

    // Respect reduced motion preference so visitors never get trapped in motion.
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReducedMotion) {
      finishIntro(false);
      return;
    }

    try {
      if (window.localStorage.getItem(INTRO_SEEN_KEY) === "1") return;
    } catch {
      // Storage can be disabled in private contexts; still play once for this page load.
    }
    setEntered(false);
  }, []);

  // Only show on desktop / wide viewports that can fit the full trajectory
  useEffect(() => {
    const checkViewport = () => {
      setDesktopOk(canFitFullTrajectory());
    };
    checkViewport();
    window.addEventListener("resize", checkViewport);
    return () => window.removeEventListener("resize", checkViewport);
  }, []);

  // Bail out cleanly if WebGL failed to initialize so the homepage is never blocked.
  useEffect(() => {
    if (!rendererFailed) return;
    finishIntro(false);
  }, [rendererFailed]);

  // Typing animation for the real-time equation readout
  useEffect(() => {
    setTypedStep(0);
    let step = 0;
    const id = window.setInterval(() => {
      step++;
      setTypedStep(step);
      if (step >= 3) window.clearInterval(id);
    }, 260);
    return () => window.clearInterval(id);
  }, [angleDeg]);

  const setClampedAngle = (next: number) => {
    const clamped = Math.round(Math.max(18, Math.min(72, next)));
    angleRef.current = clamped;
    setAngleDeg(clamped);
  };

  const skipIntro = () => {
    finishIntro(true);
  };

  const triggerTestFire = () => {
    fireSignalRef.current += 1;
  };

  const resetCameraView = () => {
    const c = camControlRef.current;
    c.targetYaw = 0;
    c.targetPitch = 0;
    c.targetPanX = 0;
    c.targetPanY = 0;
  };

  const lockAngleAndPan = () => {
    phaseRef.current = "panning";
    setPhase("panning");
    setFlightEq(null);
    panProgressRef.current = 0;
    resetCameraView();
  };

  const launchShot = () => {
    setFadeOut(false);
    setStuckGlass(false);
    setDamageActive(false);
    setEyelidState("open");
    setBlackVoid(false);
    setRippleActive(false);
    fireSignalRef.current += 1;
    launchSignalRef.current += 1;
    phaseRef.current = "flight";
    setPhase("flight");
    setFlightEq("forces");
    resetCameraView();
  };

  const backToAim = () => {
    sceneResetSignalRef.current += 1;
    setStuckGlass(false);
    setDamageActive(false);
    setEyelidState("open");
    setBlackVoid(false);
    setRippleActive(false);
    setFadeOut(false);
    phaseRef.current = "aim";
    setPhase("aim");
    setFlightEq(null);
    panProgressRef.current = 0;
    resetCameraView();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (entered || !desktopOk) return;
      if (e.key === "Escape") {
        skipIntro();
      } else if (e.key === "ArrowLeft" && phaseRef.current === "aim") {
        e.preventDefault();
        setClampedAngle(angleRef.current - 2);
      } else if (e.key === "ArrowRight" && phaseRef.current === "aim") {
        e.preventDefault();
        setClampedAngle(angleRef.current + 2);
      } else if (e.key === "Enter" && phaseRef.current === "aim") {
        e.preventDefault();
        lockAngleAndPan();
      } else if (e.key === " ") {
        e.preventDefault();
        if (phaseRef.current === "ready" || phaseRef.current === "impact") {
          launchShot();
        } else {
          triggerTestFire();
        }
      } else if (e.key.toLowerCase() === "r") {
        resetCameraView();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entered, desktopOk]);

  // Let the first visit play through without requiring the visitor to operate the HUD.
  useEffect(() => {
    if (entered || !desktopOk) return;
    let panLaunchTimer = 0;
    const lockTimer = window.setTimeout(() => {
      if (phaseRef.current === "aim") lockAngleAndPan();
    }, 900);
    const launchTimer = window.setTimeout(() => {
      if (phaseRef.current === "ready") {
        launchShot();
      } else {
        if (phaseRef.current === "aim") lockAngleAndPan();
        if (phaseRef.current === "panning") {
          panLaunchTimer = window.setTimeout(() => {
            if (phaseRef.current === "ready") launchShot();
          }, 1750);
        }
      }
    }, 2800);
    return () => {
      window.clearTimeout(lockTimer);
      window.clearTimeout(launchTimer);
      window.clearTimeout(panLaunchTimer);
    };
  }, [entered, desktopOk]);

  // Grab & move camera around the stage (with subtle hover parallax when idle)
  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = camControlRef.current;
    grabRef.current = {
      x: e.clientX,
      y: e.clientY,
      yaw: c.targetYaw,
      pitch: c.targetPitch,
      panX: c.targetPanX,
      panY: c.targetPanY,
    };
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
    const c = camControlRef.current;
    c.hoverX = nx;
    c.hoverY = ny;

    if (!grabRef.current) return;
    const dx = e.clientX - grabRef.current.x;
    const dy = e.clientY - grabRef.current.y;

    if (phaseRef.current === "ready") {
      // Subtle look-around behind the catapult
      c.targetYaw = Math.max(-0.35, Math.min(0.35, grabRef.current.yaw - dx * 0.0022));
      c.targetPitch = Math.max(-0.18, Math.min(0.24, grabRef.current.pitch + dy * 0.0018));
    } else {
      // Orbit & gentle pan while keeping the full trajectory safely inside view
      c.targetYaw = Math.max(-0.55, Math.min(0.55, grabRef.current.yaw - dx * 0.0028));
      c.targetPitch = Math.max(-0.22, Math.min(0.38, grabRef.current.pitch + dy * 0.0022));
      c.targetPanX = Math.max(-4.5, Math.min(4.5, grabRef.current.panX - dx * 0.012));
      c.targetPanY = Math.max(-2.2, Math.min(2.6, grabRef.current.panY + dy * 0.008));
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    grabRef.current = null;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  // Main Three.js scene with viewport-fitted trajectory, grab-to-move camera & pan behind catapult
  useEffect(() => {
    if (!desktopOk || entered) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      // Keep the intro escapable when WebGL is unavailable or the GPU is busy.
      setRendererFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(PALETTE.bg, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(PALETTE.bg);
    scene.fog = new THREE.Fog(PALETTE.fog, 58, 120);

    let pmrem: THREE.PMREMGenerator | null = null;
    let envTarget: THREE.WebGLRenderTarget | null = null;
    try {
      pmrem = new THREE.PMREMGenerator(renderer);
      envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
      scene.environment = envTarget.texture;
    } catch {
      // Fall back to direct lights if PMREM/RoomEnvironment fails on software WebGL.
    }

    const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 180);
    // Target point & distance dynamically fitted to viewport so full arc stays inside frame
    const sideTarget = new THREE.Vector3(13.8, 5.8, 0);
    const backPos = new THREE.Vector3(-6.4, 3.65, 2.1);
    const backTarget = new THREE.Vector3(28.0, 4.2, 0);
    let fittedRadius = 29.0;

    const ambient = new THREE.AmbientLight(0xd8e6ff, 0.48);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0xaad0ff, 2.0);
    keyLight.position.set(10, 18, 14);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0x3fb950, 0.85);
    fillLight.position.set(-10, 8, -8);
    scene.add(fillLight);
    const backRim = new THREE.DirectionalLight(0xd29922, 0.75);
    backRim.position.set(22, 9, -8);
    scene.add(backRim);

    // Futuristic reflective testing-bay deck
    const deckTex = createFuturisticDeckTexture();
    const floorGeo = new THREE.PlaneGeometry(84, 38);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: deckTex,
      roughness: 0.28,
      metalness: 0.58,
      envMapIntensity: 0.9,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(16, -0.02, 0);
    scene.add(floor);

    // Recessed glowing runway lane strips leading downrange to the 28m target
    const laneStripGeo = new THREE.BoxGeometry(34, 0.03, 0.14);
    const laneStripMat = new THREE.MeshBasicMaterial({
      color: PALETTE.axisX,
      transparent: true,
      opacity: 0.72,
    });
    for (const zRail of [-2.45, 2.45]) {
      const strip = new THREE.Mesh(laneStripGeo, laneStripMat);
      strip.position.set(14.5, 0.01, zRail);
      scene.add(strip);
    }

    // Distant architectural vertical light pylons for depth & perspective
    const pylonGeo = new THREE.BoxGeometry(0.18, 17.5, 0.26);
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x21262d,
      roughness: 0.4,
      metalness: 0.75,
    });
    const pylonGlowGeo = new THREE.BoxGeometry(0.05, 16.5, 0.06);
    const pylonGlowMat = new THREE.MeshBasicMaterial({
      color: 0x58a6ff,
      transparent: true,
      opacity: 0.26,
    });
    for (let px = 0; px <= 35; px += 7) {
      const pylon = new THREE.Mesh(pylonGeo, pylonMat);
      pylon.position.set(px, 8.75, -4.35);
      scene.add(pylon);
      const glow = new THREE.Mesh(pylonGlowGeo, pylonGlowMat);
      glow.position.set(px, 8.75, -4.18);
      scene.add(glow);
    }

    // Modern 3D floating glassmorphic panels & prisms drifting in the background
    interface FloatingGlass {
      group: THREE.Group;
      baseY: number;
      baseX: number;
      speed: number;
      ampY: number;
      ampX: number;
      phase: number;
      rotSpeed: THREE.Vector3;
    }
    const floatersGroup = new THREE.Group();
    scene.add(floatersGroup);
    const floaters: FloatingGlass[] = [];
    const floaterMats: THREE.Material[] = [];
    const floaterGeos: THREE.BufferGeometry[] = [];
    const floaterSpecs = [
      { x: 4.5, y: 12.2, z: -7.5, w: 3.2, h: 1.9, d: 0.14, color: 0x58a6ff, phase: 0.2 },
      { x: 11.8, y: 14.0, z: -10.5, w: 4.0, h: 2.3, d: 0.16, color: 0x3fb950, phase: 1.4 },
      { x: 19.5, y: 11.8, z: -8.2, w: 2.9, h: 1.7, d: 0.14, color: 0xbc8cff, phase: 2.7 },
      { x: 25.8, y: 13.4, z: -9.8, w: 3.4, h: 2.0, d: 0.16, color: 0xd29922, phase: 3.9 },
      { x: 7.8, y: 6.2, z: -9.0, w: 1.8, h: 1.8, d: 1.8, color: 0x58a6ff, phase: 0.9, prism: true },
      { x: 22.0, y: 5.5, z: -11.5, w: 2.2, h: 2.2, d: 2.2, color: 0x3fb950, phase: 2.1, prism: true },
      { x: 31.5, y: 8.8, z: -7.8, w: 2.6, h: 1.6, d: 0.14, color: 0x79c0ff, phase: 4.6 },
    ];
    for (const sp of floaterSpecs) {
      const g = new THREE.Group();
      const geo = sp.prism
        ? new THREE.OctahedronGeometry(sp.w * 0.52, 0)
        : new THREE.BoxGeometry(sp.w, sp.h, sp.d);
      const mat = new THREE.MeshPhysicalMaterial({
        color: sp.color,
        roughness: 0.14,
        metalness: 0.12,
        transparent: true,
        opacity: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        reflectivity: 1.0,
      });
      const mesh = new THREE.Mesh(geo, mat);
      const edgeGeo = new THREE.EdgesGeometry(geo);
      const edgeMat = new THREE.LineBasicMaterial({
        color: sp.color,
        transparent: true,
        opacity: 0.42,
      });
      g.add(mesh, new THREE.LineSegments(edgeGeo, edgeMat));
      g.position.set(sp.x, sp.y, sp.z);
      floatersGroup.add(g);
      floaterGeos.push(geo, edgeGeo);
      floaterMats.push(mat, edgeMat);
      floaters.push({
        group: g,
        baseX: sp.x,
        baseY: sp.y,
        speed: 0.35 + (sp.phase % 0.25),
        ampY: 0.55 + (sp.prism ? 0.3 : 0.1),
        ampX: 0.45,
        phase: sp.phase,
        rotSpeed: new THREE.Vector3(
          sp.prism ? 0.28 : 0.06,
          sp.prism ? 0.42 : 0.14,
          sp.prism ? 0.16 : 0.05,
        ),
      });
    }

    // Coordinate grids (crisp & subtle over the futuristic deck)
    const groundMinor: number[] = [];
    const groundMajor: number[] = [];
    for (let x = -4; x <= 40; x++) {
      (x % 5 === 0 ? groundMajor : groundMinor).push(x, 0.006, -8, x, 0.006, 8);
    }
    for (let z = -8; z <= 8; z++) {
      (z % 4 === 0 ? groundMajor : groundMinor).push(-4, 0.006, z, 40, 0.006, z);
    }
    scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(groundMinor, 3)), new THREE.LineBasicMaterial({ color: 0x1a2230, transparent: true, opacity: 0.45 })));
    scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(groundMajor, 3)), new THREE.LineBasicMaterial({ color: 0x303e52, transparent: true, opacity: 0.7 })));

    const wallMinor: number[] = [];
    const wallMajor: number[] = [];
    for (let x = 0; x <= 35; x++) {
      (x % 5 === 0 ? wallMajor : wallMinor).push(x, 0, -4, x, 18, -4);
    }
    for (let y = 0; y <= 18; y++) {
      (y % 5 === 0 ? wallMajor : wallMinor).push(0, y, -4, 35, y, -4);
    }
    scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(wallMinor, 3)), new THREE.LineBasicMaterial({ color: 0x161b22, transparent: true, opacity: 0.5 })));
    scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(wallMajor, 3)), new THREE.LineBasicMaterial({ color: 0x2b3648, transparent: true, opacity: 0.85 })));

    // Primary axes
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-2, 0.025, 0), new THREE.Vector3(38, 0.025, 0)]), new THREE.LineBasicMaterial({ color: PALETTE.axisX })));
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -4), new THREE.Vector3(0, 18.5, -4)]), new THREE.LineBasicMaterial({ color: PALETTE.axisY })));

    // Launch pad & catapult
    const padGeo = new THREE.BoxGeometry(4.4, 0.24, 3.4);
    const pad = new THREE.Mesh(padGeo, new THREE.MeshStandardMaterial({ color: PALETTE.pad, roughness: 0.65, metalness: 0.4 }));
    pad.position.set(0, 0.12, 0);
    scene.add(pad);
    const padEdges = new THREE.LineSegments(new THREE.EdgesGeometry(padGeo), new THREE.LineBasicMaterial({ color: PALETTE.padEdge }));
    padEdges.position.copy(pad.position);
    scene.add(padEdges);

    const catapult = buildCatapult();
    catapult.root.position.set(0, 0.24, 0);
    scene.add(catapult.root);

    const bowlingBall = buildBowlingBall();
    catapult.cradleTip.add(bowlingBall.mesh);

    // Target frame + frosted opaque glass screen at 28m
    const frameGeo = new THREE.BoxGeometry(0.18, 7.6, 13.5);
    const frameEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(frameGeo),
      new THREE.LineDashedMaterial({ color: PALETTE.targetMark, dashSize: 0.6, gapSize: 0.35 }),
    );
    frameEdges.computeLineDistances();
    frameEdges.position.set(28, 4.0, 0);
    scene.add(frameEdges);

    const muralTex = createGlassMuralTexture();
    const glassGeo = new THREE.BoxGeometry(0.14, 7.4, 13.3);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: muralTex,
      roughness: 0.24,
      metalness: 0.12,
      transparent: true,
      opacity: 0.94,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    });
    const glassPane = new THREE.Mesh(glassGeo, glassMat);
    glassPane.position.set(28, 4.0, 0);
    scene.add(glassPane);

    // Pre-built UV-mapped triangular glass shards for slow-motion shatter
    interface GlassShard {
      mesh: THREE.Mesh;
      vel: THREE.Vector3;
      rotVel: THREE.Vector3;
      origin: THREE.Vector3;
    }
    const shardsGroup = new THREE.Group();
    shardsGroup.visible = false;
    scene.add(shardsGroup);
    const shards: GlassShard[] = [];
    const shardMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: muralTex,
      roughness: 0.18,
      metalness: 0.22,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
    });
    const shardCols = 8;
    const shardRows = 5;
    const glassW = 13.3;
    const glassH = 7.4;
    const makeTriShard = (
      z0: number, y0: number,
      z1: number, y1: number,
      z2: number, y2: number,
    ) => {
      const cz = (z0 + z1 + z2) / 3;
      const cy = (y0 + y1 + y2) / 3;
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array([
        0, y0 - cy, z0 - cz,
        0, y1 - cy, z1 - cz,
        0, y2 - cy, z2 - cz,
      ]);
      const u = (z: number) => (z + glassW * 0.5) / glassW;
      const v = (y: number) => (y + glassH * 0.5) / glassH;
      const uvs = new Float32Array([
        u(z0), v(y0),
        u(z1), v(y1),
        u(z2), v(y2),
      ]);
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, shardMat);
      const origin = new THREE.Vector3(28, 4.0 + cy, cz);
      mesh.position.copy(origin);
      shardsGroup.add(mesh);
      shards.push({
        mesh,
        vel: new THREE.Vector3(),
        rotVel: new THREE.Vector3(),
        origin,
      });
    };
    for (let c = 0; c < shardCols; c++) {
      for (let r = 0; r < shardRows; r++) {
        const zL = -glassW * 0.5 + (c / shardCols) * glassW;
        const zR = -glassW * 0.5 + ((c + 1) / shardCols) * glassW;
        const yB = -glassH * 0.5 + (r / shardRows) * glassH;
        const yT = -glassH * 0.5 + ((r + 1) / shardRows) * glassH;
        const jz = (Math.sin(c * 12.9 + r * 7.1) * 0.14);
        const jy = (Math.cos(c * 5.3 + r * 11.7) * 0.12);
        const zM = (zL + zR) * 0.5 + jz;
        const yM = (yB + yT) * 0.5 + jy;
        makeTriShard(zL, yB, zR, yB, zM, yM);
        makeTriShard(zR, yB, zR, yT, zM, yM);
        makeTriShard(zR, yT, zL, yT, zM, yM);
        makeTriShard(zL, yT, zL, yB, zM, yM);
      }
    }

    // Static tick labels
    for (const m of [0, 5, 10, 15, 20, 25, 28]) {
      const sprite = makeLabelSprite(
        m === 0 ? "0 m" : m === 28 ? "Target · 28 m" : `${m} m`,
        m === 28 ? "#d29922" : "#e6edf3",
        m === 28 ? "rgba(210, 153, 34, 0.55)" : "#30363d",
      );
      sprite.position.set(m, 0.52, 2.35);
      if (m === 28) sprite.scale.set(3.2, 0.82, 1);
      scene.add(sprite);
    }
    for (const h of [5, 10, 15]) {
      const sprite = makeLabelSprite(`${h} m`, "#8b949e", "#30363d");
      sprite.position.set(-1.7, h, -4);
      scene.add(sprite);
    }

    // ---- Task 4 Dynamic Aiming Guides ----
    // 1. Dim dashed vacuum prediction curve
    const vacGeo = new THREE.BufferGeometry();
    const vacLine = new THREE.Line(
      vacGeo,
      new THREE.LineDashedMaterial({ color: PALETTE.vacLine, dashSize: 0.55, gapSize: 0.4, transparent: true, opacity: 0.5 }),
    );
    scene.add(vacLine);

    // 2. Real quadratic air-drag arc preview (subtle bright curve)
    const dragGeo = new THREE.BufferGeometry();
    const dragLine = new THREE.Line(
      dragGeo,
      new THREE.LineBasicMaterial({ color: PALETTE.dragLine, transparent: true, opacity: 0.85 }),
    );
    scene.add(dragLine);

    // 3. Launch angle arc sector & velocity vector arrow
    const angleArcGeo = new THREE.BufferGeometry();
    const angleArc = new THREE.Line(angleArcGeo, new THREE.LineBasicMaterial({ color: PALETTE.targetMark }));
    scene.add(angleArc);

    const launchArrow = new THREE.ArrowHelper(
      new THREE.Vector3(1, 1, 0).normalize(),
      new THREE.Vector3(0, LAUNCH_Y, 0),
      3.8,
      PALETTE.axisX,
      0.65,
      0.32,
    );
    scene.add(launchArrow);

    const thetaSprite = makeLabelSprite("θ = 42°", "#d29922");
    thetaSprite.scale.set(2.3, 0.65, 1);
    scene.add(thetaSprite);

    // 4. Max height apex dot, vertical drop line & sprite
    const apexDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 16, 16),
      new THREE.MeshBasicMaterial({ color: PALETTE.apex }),
    );
    scene.add(apexDot);

    const apexDropGeo = new THREE.BufferGeometry();
    const apexDrop = new THREE.Line(
      apexDropGeo,
      new THREE.LineDashedMaterial({ color: PALETTE.apex, dashSize: 0.35, gapSize: 0.25, transparent: true, opacity: 0.6 }),
    );
    scene.add(apexDrop);

    const apexSprite = makeLabelSprite("Hmax", "#3fb950");
    apexSprite.scale.set(2.8, 0.72, 1);
    scene.add(apexSprite);

    // 5. Expected range ground marker ring
    const rangeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.48, 24),
      new THREE.MeshBasicMaterial({ color: PALETTE.targetMark, side: THREE.DoubleSide }),
    );
    rangeRing.rotation.x = -Math.PI / 2;
    scene.add(rangeRing);

    const rangeSprite = makeLabelSprite("R", "#d29922");
    rangeSprite.scale.set(2.5, 0.66, 1);
    scene.add(rangeSprite);

    const setLinePointsSafe = (line: THREE.Line, pts: THREE.Vector3[]) => {
      const geo = line.geometry;
      const pos = geo.getAttribute("position") as THREE.BufferAttribute | undefined;
      if (!pos || pos.count < pts.length) {
        geo.dispose();
        const nextGeo = new THREE.BufferGeometry().setFromPoints(pts);
        line.geometry = nextGeo;
        return;
      }
      for (let i = 0; i < pts.length; i++) {
        pos.setXYZ(i, pts[i].x, pts[i].y, pts[i].z);
      }
      pos.needsUpdate = true;
      geo.setDrawRange(0, pts.length);
      geo.computeBoundingSphere();
    };

    let lastRenderedAngle = -1;
    const syncAimVisuals = (deg: number) => {
      const s = computeTrajectory(deg);
      const rad = (deg * Math.PI) / 180;

      setLinePointsSafe(vacLine, s.vacPoints);
      vacLine.computeLineDistances();
      setLinePointsSafe(dragLine, s.dragPoints);

      // Angle arc
      const arcPts: THREE.Vector3[] = [];
      const arcR = 2.6;
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * rad;
        arcPts.push(new THREE.Vector3(Math.cos(a) * arcR, LAUNCH_Y + Math.sin(a) * arcR, 0));
      }
      angleArcGeo.setFromPoints(arcPts);

      // Velocity vector arrow
      launchArrow.setDirection(new THREE.Vector3(Math.cos(rad), Math.sin(rad), 0).normalize());

      thetaSprite.position.set(
        Math.cos(rad * 0.5) * 3.6,
        LAUNCH_Y + Math.sin(rad * 0.5) * 3.6,
        0.1,
      );
      updateLabelSprite(thetaSprite, `θ = ${deg}°`, "#d29922", "rgba(210, 153, 34, 0.55)");

      // Apex height marker
      apexDot.position.set(s.apexX, s.maxH, 0);
      apexDropGeo.setFromPoints([
        new THREE.Vector3(s.apexX, 0.03, 0),
        new THREE.Vector3(s.apexX, s.maxH, 0),
      ]);
      apexDrop.computeLineDistances();
      apexSprite.position.set(s.apexX, s.maxH + 0.95, 0);
      updateLabelSprite(apexSprite, `Hmax ${s.maxH.toFixed(1)} m`, "#3fb950", "rgba(63, 185, 80, 0.55)");

      // Expected range landing marker
      rangeRing.position.set(s.rangeDrag, 0.04, 0);
      rangeSprite.position.set(s.rangeDrag, 1.15, 0);
      updateLabelSprite(rangeSprite, `R ${s.rangeDrag.toFixed(1)} m`, "#d29922", "rgba(210, 153, 34, 0.55)");
    };
    syncAimVisuals(angleRef.current);

    // ---- Live Flight Objects (White Trail, Spinning Ball & Force Arrows) ----
    const flightBall = buildBowlingBall();
    flightBall.mesh.visible = false;
    scene.add(flightBall.mesh);

    const MAX_TRAIL = 320;
    const trailPositions = new Float32Array(MAX_TRAIL * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPositions, 3));
    trailGeo.setDrawRange(0, 0);
    const trailLine = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.96 }),
    );
    trailLine.frustumCulled = false;
    scene.add(trailLine);

    const fgArrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 2.4, 0xf85149, 0.45, 0.24);
    const fdArrow = new THREE.ArrowHelper(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(), 1.8, 0x58a6ff, 0.4, 0.22);
    const velArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 2.8, 0x3fb950, 0.48, 0.25);
    fgArrow.visible = false;
    fdArrow.visible = false;
    velArrow.visible = false;
    scene.add(fgArrow, fdArrow, velArrow);

    const fgLabel = makeLabelSprite("Fg", "#f85149", "rgba(248, 81, 73, 0.55)");
    const fdLabel = makeLabelSprite("Fd", "#58a6ff", "rgba(88, 166, 255, 0.55)");
    const velLabel = makeLabelSprite("v", "#3fb950", "rgba(63, 185, 80, 0.55)");
    fgLabel.scale.set(1.3, 0.44, 1);
    fdLabel.scale.set(1.3, 0.44, 1);
    velLabel.scale.set(1.2, 0.44, 1);
    fgLabel.visible = false;
    fdLabel.visible = false;
    velLabel.visible = false;
    scene.add(fgLabel, fdLabel, velLabel);

    const setFlightVisible = (vis: boolean) => {
      flightBall.mesh.visible = vis;
      fgArrow.visible = vis;
      fdArrow.visible = vis;
      velArrow.visible = vis;
      fgLabel.visible = vis;
      fdLabel.visible = vis;
      velLabel.visible = vis;
      bowlingBall.mesh.visible = !vis;
    };

    const flightState = {
      active: false,
      x: 0,
      y: LAUNCH_Y,
      vx: 0,
      vy: 0,
      t: 0,
      trailCount: 0,
      bounces: 0,
      rolling: false,
      passedDragEq: false,
      passedApexEq: false,
      clearedEq: false,
    };

    const resetFlight = () => {
      flightState.active = false;
      flightState.trailCount = 0;
      trailGeo.setDrawRange(0, 0);
      setFlightVisible(false);
    };

    const startFlight = (deg: number) => {
      glassPane.visible = true;
      shardsGroup.visible = false;
      const rad = (deg * Math.PI) / 180;
      flightState.active = true;
      flightState.x = 0;
      flightState.y = LAUNCH_Y;
      flightState.vx = V0 * Math.cos(rad);
      flightState.vy = V0 * Math.sin(rad);
      flightState.t = 0;
      flightState.trailCount = 1;
      flightState.bounces = 0;
      flightState.rolling = false;
      flightState.passedDragEq = false;
      flightState.passedApexEq = false;
      flightState.clearedEq = false;

      trailPositions[0] = 0;
      trailPositions[1] = LAUNCH_Y;
      trailPositions[2] = 0;
      trailGeo.setDrawRange(0, 1);
      (trailGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;

      flightBall.mesh.position.set(0, LAUNCH_Y, 0);
      flightBall.mesh.rotation.set(0.25, -0.35, 0.15);
      setFlightVisible(true);
    };

    const deriv = (cvx: number, cvy: number) => {
      const speed = Math.hypot(cvx, cvy);
      return {
        ax: -DRAG_K * speed * cvx,
        ay: -G - DRAG_K * speed * cvy,
      };
    };

    const stepFlightRK4 = (subDt: number) => {
      const k1 = deriv(flightState.vx, flightState.vy);
      const k2 = deriv(flightState.vx + 0.5 * subDt * k1.ax, flightState.vy + 0.5 * subDt * k1.ay);
      const k3 = deriv(flightState.vx + 0.5 * subDt * k2.ax, flightState.vy + 0.5 * subDt * k2.ay);
      const k4 = deriv(flightState.vx + subDt * k3.ax, flightState.vy + subDt * k3.ay);

      const dvx = (subDt / 6) * (k1.ax + 2 * k2.ax + 2 * k3.ax + k4.ax);
      const dvy = (subDt / 6) * (k1.ay + 2 * k2.ay + 2 * k3.ay + k4.ay);

      flightState.x += (flightState.vx + 0.5 * dvx) * subDt;
      flightState.y += (flightState.vy + 0.5 * dvy) * subDt;
      flightState.vx += dvx;
      flightState.vy += dvy;
      flightState.t += subDt;
    };

    const resize = () => {
      const parent = canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      const aspect = w / Math.max(1, h);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);

      // Fit full trajectory [x: -2..32, y: 0..17] comfortably inside the viewport
      const tanHalfV = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      const distV = 9.4 / tanHalfV;
      const distH = 19.6 / (tanHalfV * Math.max(1.2, aspect));
      fittedRadius = Math.max(25.5, distV, distH);
    };
    resize();
    window.addEventListener("resize", resize);

    let armAngle = 0.24;
    let armVel = 0;
    let armTarget = 0.24;
    let lastFireSignal = fireSignalRef.current;
    let lastLaunchSignal = launchSignalRef.current;
    let lastSceneResetSignal = sceneResetSignalRef.current;
    let resetTimer = 0;
    let chassisRecoil = 0;
    let chassisVel = 0;
    let shatterActive = false;
    let impactElapsed = 0;
    let rippleTriggered = false;

    const sidePos = new THREE.Vector3();
    const sideLook = new THREE.Vector3();
    const curBackPos = new THREE.Vector3();
    const curBackLook = new THREE.Vector3();
    const chasePos = new THREE.Vector3();
    const chaseLook = new THREE.Vector3();
    const finalCamPos = new THREE.Vector3();
    const finalLookAt = new THREE.Vector3();
    const tmpDir = new THREE.Vector3();

    const easeInOutCubic = (x: number) =>
      x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

    let rafId = 0;
    let lastTime = performance.now();
    const startTime = lastTime;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;
      const t = (now - startTime) * 0.001;

      if (angleRef.current !== lastRenderedAngle) {
        lastRenderedAngle = angleRef.current;
        syncAimVisuals(angleRef.current);
      }

      if (phaseRef.current === "aim" && (flightState.active || flightState.trailCount > 0)) {
        resetFlight();
      }

      if (fireSignalRef.current !== lastFireSignal) {
        lastFireSignal = fireSignalRef.current;
        armTarget = -1.28;
        armVel = -11.5;
        chassisVel = -1.4;
        resetTimer = 1.15;
      }

      if (launchSignalRef.current !== lastLaunchSignal) {
        lastLaunchSignal = launchSignalRef.current;
        startFlight(angleRef.current);
      }

      if (sceneResetSignalRef.current !== lastSceneResetSignal) {
        lastSceneResetSignal = sceneResetSignalRef.current;
        glassPane.visible = true;
        shardsGroup.visible = false;
      }

      if (resetTimer > 0) {
        resetTimer -= dt;
        if (resetTimer <= 0) armTarget = 0.24;
      }

      const k = armTarget < 0 ? 150 : 28;
      const c = armTarget < 0 ? 13 : 9;
      armVel += ((armTarget - armAngle) * k - armVel * c) * dt;
      armAngle += armVel * dt;
      if (armAngle < -1.32) {
        armAngle = -1.32;
        armVel = Math.abs(armVel) * 0.34;
      }
      catapult.armPivot.rotation.z = armAngle;
      catapult.updateRopes();

      // Subtle spin on the glossy bowling ball while seated in the cup
      bowlingBall.mesh.rotation.y = -0.35 + Math.sin(t * 0.7) * 0.55;
      bowlingBall.mesh.rotation.x = 0.25 + Math.cos(t * 0.5) * 0.14;

      // Real RK4 flight + live white trail + spinning ball + live force vectors
      if (flightState.active) {
        const subSteps = 3;
        const subDt = dt / subSteps;
        for (let i = 0; i < subSteps; i++) {
          if (flightState.rolling) {
            flightState.x += flightState.vx * subDt;
            flightState.y = 0.42;
            flightState.vy = 0;
            flightState.t += subDt;
          } else {
            stepFlightRK4(subDt);
            if (flightState.y <= 0.42 && flightState.x < 27.6) {
              flightState.y = 0.42;
              if (Math.abs(flightState.vy) >= 1.15) {
                flightState.vy = Math.abs(flightState.vy) * 0.62;
                flightState.vx = Math.max(flightState.vx * 0.94, 4.8);
                flightState.bounces += 1;
              } else {
                flightState.vy = 0;
                flightState.vx = Math.max(flightState.vx, 5.2);
                flightState.rolling = true;
              }
            }
          }
          if (flightState.x >= 27.6) {
            flightState.x = 27.6;
            break;
          }
        }

        const ballPos = flightBall.mesh.position;
        ballPos.set(flightState.x, Math.max(0.42, flightState.y), 0);
        if (flightState.rolling) {
          flightBall.mesh.rotation.z -= (flightState.vx / 0.42) * dt;
        } else {
          flightBall.mesh.rotation.z -= 7.2 * dt;
          flightBall.mesh.rotation.x += 1.4 * dt;
        }

        if (flightState.trailCount < MAX_TRAIL) {
          const idx = flightState.trailCount * 3;
          trailPositions[idx] = ballPos.x;
          trailPositions[idx + 1] = ballPos.y;
          trailPositions[idx + 2] = 0;
          flightState.trailCount += 1;
          trailGeo.setDrawRange(0, flightState.trailCount);
          (trailGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
        }

        const speed = Math.hypot(flightState.vx, flightState.vy);
        if (speed > 0.05) {
          // Gravity vector Fg (constant downward)
          const fgLen = 2.3;
          fgArrow.position.copy(ballPos);
          fgArrow.setDirection(tmpDir.set(0, -1, 0));
          fgArrow.setLength(fgLen, 0.45, 0.24);
          fgLabel.position.set(ballPos.x + 0.65, ballPos.y - fgLen + 0.2, 0.1);

          // Air drag vector Fd (opposes velocity, scales with v^2)
          const fdLen = Math.min(2.6, Math.max(0.7, 0.0085 * speed * speed));
          tmpDir.set(-flightState.vx / speed, -flightState.vy / speed, 0);
          fdArrow.position.copy(ballPos);
          fdArrow.setDirection(tmpDir);
          fdArrow.setLength(fdLen, 0.38, 0.2);
          fdLabel.position.set(
            ballPos.x + tmpDir.x * (fdLen + 0.45),
            ballPos.y + tmpDir.y * (fdLen + 0.45) + 0.25,
            0.1,
          );

          // Velocity vector v (tangent to path)
          const vLen = Math.min(3.4, Math.max(1.2, speed * 0.18));
          tmpDir.set(flightState.vx / speed, flightState.vy / speed, 0);
          velArrow.position.copy(ballPos);
          velArrow.setDirection(tmpDir);
          velArrow.setLength(vLen, 0.48, 0.24);
          velLabel.position.set(
            ballPos.x + tmpDir.x * (vLen + 0.55),
            ballPos.y + tmpDir.y * (vLen + 0.4),
            0.1,
          );
        }

        // Timed mid-flight equation transitions
        if (!flightState.passedDragEq && flightState.t > 0.72) {
          flightState.passedDragEq = true;
          setFlightEq("drag");
        } else if (!flightState.passedApexEq && flightState.vy <= 0.15) {
          flightState.passedApexEq = true;
          setFlightEq("apex");
        } else if (!flightState.clearedEq && flightState.t > 2.25 && flightState.vy < -2.2) {
          flightState.clearedEq = true;
          setFlightEq(null);
        }

        // Only shatter when the ball actually reaches the glass pane (x >= 27.6m)
        if (flightState.x >= 27.6) {
          flightState.active = false;
          phaseRef.current = "impact";
          setPhase("impact");
          setFlightEq(null);
          shatterActive = true;
          impactElapsed = 0;
          rippleTriggered = false;
          glassPane.visible = false;
          shardsGroup.visible = true;
          playGlassCrackSound();
          const impY = Math.max(0.6, flightState.y);
          for (const s of shards) {
            s.mesh.position.copy(s.origin);
            s.mesh.rotation.set(0, 0, 0);
            const dy = s.origin.y - impY;
            const dz = s.origin.z;
            const dist = Math.max(0.4, Math.hypot(dy, dz));
            const burst = 5.5 + 11.0 / (dist + 0.6);
            s.vel.set(
              4.2 + burst * 0.9 + Math.random() * 4.5,
              (dy / dist) * burst * 0.72 + (Math.random() - 0.3) * 3.2,
              (dz / dist) * burst * 0.78 + (Math.random() - 0.5) * 2.5,
            );
            s.rotVel.set(
              (Math.random() - 0.5) * 9.0,
              (Math.random() - 0.5) * 9.0,
              (Math.random() - 0.5) * 9.0,
            );
          }
          // Hide force arrows cleanly on shatter
          fgArrow.visible = false;
          fdArrow.visible = false;
          velArrow.visible = false;
          fgLabel.visible = false;
          fdLabel.visible = false;
          velLabel.visible = false;
        }
      }

      // Bullet-time slow motion shatter -> stuck glass + damage border -> blink -> black -> rainbow portal
      if (shatterActive) {
        const prevElapsed = impactElapsed;
        impactElapsed += dt;
        const slowFactor =
          impactElapsed < 1.15
            ? 0.16
            : Math.min(0.62, 0.16 + ((impactElapsed - 1.15) / 1.4) * 0.46);
        const sDt = dt * slowFactor;

        // Bowling ball punches slowly straight through the shattering glass
        flightBall.mesh.position.x += flightState.vx * 0.55 * sDt;
        flightBall.mesh.position.y += flightState.vy * 0.35 * sDt;
        flightBall.mesh.rotation.z -= 7.2 * sDt;
        flightBall.mesh.rotation.x += 1.4 * sDt;

        for (const s of shards) {
          s.vel.y -= G * 0.68 * sDt;
          s.mesh.position.addScaledVector(s.vel, sDt);
          s.mesh.rotation.x += s.rotVel.x * sDt;
          s.mesh.rotation.y += s.rotVel.y * sDt;
          s.mesh.rotation.z += s.rotVel.z * sDt;
        }

        if (prevElapsed < 0.28 && impactElapsed >= 0.28) {
          setStuckGlass(true);
          setDamageActive(true);
        }
        if (prevElapsed < 1.15 && impactElapsed >= 1.15) {
          setEyelidState("closed");
          playBlinkCloseSound();
        }
        if (prevElapsed < 1.72 && impactElapsed >= 1.72) {
          setBlackVoid(true);
          setStuckGlass(false);
          setDamageActive(false);
        }
        if (prevElapsed < 1.92 && impactElapsed >= 1.92) {
          setEyelidState("black-open");
        }
        if (!rippleTriggered && impactElapsed >= 2.42) {
          rippleTriggered = true;
          setBlackVoid(false);
          setEyelidState("open");
          setRippleActive(true);
        }
        if (impactElapsed >= 3.85) {
          shatterActive = false;
          finishIntro(true);
          return;
        }
      }

      chassisVel += (-chassisRecoil * 55 - chassisVel * 10) * dt;
      chassisRecoil += chassisVel * dt;
      catapult.root.position.x = Math.max(-0.55, Math.min(0.2, chassisRecoil));

      // Smoothly damp grab-to-move orbit/pan values
      const camCtrl = camControlRef.current;
      const damp = 1 - Math.exp(-8.5 * dt);
      camCtrl.yaw += (camCtrl.targetYaw - camCtrl.yaw) * damp;
      camCtrl.pitch += (camCtrl.targetPitch - camCtrl.pitch) * damp;
      camCtrl.panX += (camCtrl.targetPanX - camCtrl.panX) * damp;
      camCtrl.panY += (camCtrl.targetPanY - camCtrl.panY) * damp;

      // Side profile orbit (grab-to-move + subtle idle mouse parallax)
      const yaw = camCtrl.yaw + camCtrl.hoverX * 0.045;
      const pitch = Math.max(-0.18, Math.min(0.45, 0.08 + camCtrl.pitch - camCtrl.hoverY * 0.025));

      sideLook.set(sideTarget.x + camCtrl.panX, sideTarget.y + camCtrl.panY, sideTarget.z);
      sidePos.set(
        sideLook.x + Math.sin(yaw) * Math.cos(pitch) * fittedRadius,
        Math.max(1.2, sideLook.y + Math.sin(pitch) * fittedRadius),
        sideLook.z + Math.cos(yaw) * Math.cos(pitch) * fittedRadius,
      );

      // Over-the-shoulder camera behind the catapult facing the 28m opaque glass
      curBackPos.set(
        backPos.x + camCtrl.hoverX * 0.22,
        Math.max(1.4, backPos.y + Math.sin(camCtrl.pitch) * 1.6 - camCtrl.hoverY * 0.14),
        backPos.z + Math.sin(camCtrl.yaw) * 3.8,
      );
      curBackLook.copy(backTarget);

      if (phaseRef.current === "panning") {
        panProgressRef.current = Math.min(1, panProgressRef.current + dt / 1.55);
        const eased = easeInOutCubic(panProgressRef.current);
        finalCamPos.lerpVectors(sidePos, curBackPos, eased);
        finalLookAt.lerpVectors(sideLook, curBackLook, eased);
        if (panProgressRef.current >= 1) {
          phaseRef.current = "ready";
          setPhase("ready");
        }
      } else if (phaseRef.current === "ready") {
        finalCamPos.copy(curBackPos);
        finalLookAt.copy(curBackLook);
      } else if (phaseRef.current === "flight" || phaseRef.current === "impact") {
        const bx = flightBall.mesh.position.x;
        const by = flightBall.mesh.position.y;
        // Smoothly switch into the dramatic ball-observer angle as ball nears the PR glass mural
        const observerBlend = Math.max(0, Math.min(1, (bx - 18.5) / 8.0));
        chasePos.set(
          bx - (5.2 - observerBlend * 2.5),
          Math.max(2.2, by + (2.4 - observerBlend * 1.85)),
          10.6 - observerBlend * 9.0,
        );
        chaseLook.set(
          Math.min(28.5, bx + (4.5 - observerBlend * 0.5)),
          Math.max(2.2, by - (0.35 - observerBlend * 0.25)),
          0,
        );
        finalCamPos.lerp(chasePos, 1 - Math.exp(-5.0 * dt));
        finalLookAt.lerp(chaseLook, 1 - Math.exp(-6.0 * dt));
      } else {
        finalCamPos.copy(sidePos);
        finalLookAt.copy(sideLook);
      }

      camera.position.copy(finalCamPos);
      camera.lookAt(finalLookAt);

      // Auto-move the formula card smoothly with the apex & camera movement
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (phaseRef.current === "aim" && mathCardRef.current) {
        const apexPt = apexDot.position.clone();
        apexPt.y += 1.6;
        apexPt.project(camera);
        const cardW = mathCardRef.current.offsetWidth || 340;
        const cardH = mathCardRef.current.offsetHeight || 160;
        let sx = (apexPt.x * 0.5 + 0.5) * vw - cardW * 0.5;
        let sy = (-apexPt.y * 0.5 + 0.5) * vh - cardH - 18;
        sx = Math.max(18, Math.min(vw - cardW - 18, sx));
        sy = Math.max(66, Math.min(vh - cardH - 82, sy));
        mathCardRef.current.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`;
      }

      // Auto-move the mid-flight equation popup above the flying ball
      if (phaseRef.current === "flight" && flightEqRef.current) {
        const bp = flightBall.mesh.position.clone();
        bp.y += 2.6;
        bp.project(camera);
        let fx = (bp.x * 0.5 + 0.5) * vw;
        let fy = (-bp.y * 0.5 + 0.5) * vh;
        fx = Math.max(150, Math.min(vw - 150, fx));
        fy = Math.max(92, Math.min(vh - 120, fy));
        flightEqRef.current.style.left = `${fx.toFixed(1)}px`;
        flightEqRef.current.style.top = `${fy.toFixed(1)}px`;
      }

      // Drift & gently rotate the 3D glassmorphic background panels & prisms
      for (const fl of floaters) {
        fl.group.position.y = fl.baseY + Math.sin(t * fl.speed + fl.phase) * fl.ampY;
        fl.group.position.x = fl.baseX + Math.cos(t * fl.speed * 0.65 + fl.phase) * fl.ampX;
        fl.group.rotation.x += fl.rotSpeed.x * dt;
        fl.group.rotation.y += fl.rotSpeed.y * dt;
        fl.group.rotation.z += fl.rotSpeed.z * dt;
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      bowlingBall.dispose();
      flightBall.dispose();
      trailGeo.dispose();
      envTarget?.dispose();
      pmrem?.dispose();
      vacGeo.dispose();
      dragGeo.dispose();
      angleArcGeo.dispose();
      apexDropGeo.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      deckTex.dispose();
      laneStripGeo.dispose();
      laneStripMat.dispose();
      pylonGeo.dispose();
      pylonMat.dispose();
      pylonGlowGeo.dispose();
      pylonGlowMat.dispose();
      for (const g of floaterGeos) g.dispose();
      for (const m of floaterMats) m.dispose();
      padGeo.dispose();
      frameGeo.dispose();
      glassGeo.dispose();
      glassMat.dispose();
      shardMat.dispose();
      muralTex.dispose();
      for (const s of shards) s.mesh.geometry.dispose();
      renderer.dispose();
    };
  }, [desktopOk, entered]);

  if (entered || !desktopOk) return null;

  if (rendererFailed) {
    return (
      <section className="proj-stage proj-stage--overlay proj-fallback" aria-label="Projectile motion intro">
        <div className="proj-fallback__card">
          <span className="proj-fallback__eyebrow">INTERACTIVE PHYSICS · 01</span>
          <h1>Projectile motion</h1>
          <p>Your browser couldn’t start the 3D scene. Continue to the portfolio, or refresh later to try again.</p>
          <div className="proj-fallback__actions">
            <button type="button" className="proj-btn proj-btn--primary" onClick={skipIntro}>Continue to portfolio <span aria-hidden="true">→</span></button>
            <button type="button" className="proj-btn" onClick={() => window.location.reload()}>Try again</button>
          </div>
        </div>
      </section>
    );
  }

  const dragLoss = Math.max(0, stats.rangeVac - stats.rangeDrag);
  const anglePct = ((angleDeg - 18) / (72 - 18)) * 100;

  return (
    <section
      className={`proj-stage proj-stage--overlay ${fadeOut ? "proj-stage--fade" : ""} ${rippleActive ? "proj-stage--portal" : ""}`}
      aria-label="Projectile Motion Intro"
      data-theme-locked="dark"
    >
      <canvas
        ref={canvasRef}
        className={`proj-canvas ${isDragging ? "is-dragging" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={resetCameraView}
        aria-label="Grab and drag to move the camera view"
      />

      {stuckGlass && (
        <div className="proj-stuck-glass" aria-hidden="true">
          <svg viewBox="0 0 800 520" fill="none" xmlns="http://www.w3.org/2000/svg">
            {/* Multi-faceted translucent tempered glass shard planes */}
            <polygon points="155,78 395,46 540,128 655,260 545,420 340,468 178,392 98,236" fill="rgba(176, 214, 255, 0.14)" stroke="rgba(235, 244, 255, 0.72)" strokeWidth="2.2" />
            <polygon points="372,248 395,46 540,128" fill="rgba(255, 255, 255, 0.11)" />
            <polygon points="372,248 540,128 655,260" fill="rgba(121, 192, 255, 0.08)" />
            <polygon points="372,248 545,420 340,468" fill="rgba(255, 195, 210, 0.07)" />
            <polygon points="372,248 155,78 98,236" fill="rgba(165, 224, 255, 0.09)" />
            <polygon points="372,248 178,392 340,468" fill="rgba(255, 255, 255, 0.06)" />
            {/* Chromatic aberration hairline offset cracks */}
            <path d="M372 248 L155 78 M372 248 L395 46 M372 248 L540 128 M372 248 L655 260 M372 248 L545 420 M372 248 L340 468 M372 248 L178 392 M372 248 L98 236" stroke="rgba(88, 166, 255, 0.45)" strokeWidth="2.8" transform="translate(-1.5, -0.5)" />
            <path d="M372 248 L155 78 M372 248 L395 46 M372 248 L540 128 M372 248 L655 260 M372 248 L545 420 M372 248 L340 468 M372 248 L178 392 M372 248 L98 236" stroke="rgba(255, 110, 130, 0.35)" strokeWidth="2.2" transform="translate(1.5, 0.6)" />
            {/* Crisp white primary fracture lines & secondary stress branches */}
            <path
              d="M372 248 L155 78 M372 248 L395 46 M372 248 L540 128 M372 248 L655 260 M372 248 L545 420 M372 248 L340 468 M372 248 L178 392 M372 248 L98 236 M285 178 L385 130 M468 182 L552 212 M445 316 L516 335 M292 328 L250 385 M246 210 L185 170 M325 112 L300 72 M508 98 L490 62 M600 296 L628 338"
              stroke="rgba(240, 246, 255, 0.9)"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            {/* Concentric tempered-glass stress rings around impact point */}
            <polygon points="342,226 376,214 404,238 394,274 360,282 336,258" stroke="rgba(240, 246, 255, 0.72)" strokeWidth="1.4" fill="rgba(255, 255, 255, 0.14)" />
            <polygon points="296,192 384,158 456,212 440,310 352,334 282,276" stroke="rgba(210, 232, 255, 0.45)" strokeWidth="1.15" />
            <circle cx="372" cy="248" r="7" fill="rgba(255, 255, 255, 0.72)" />
          </svg>
        </div>
      )}

      {damageActive && <div className="proj-damage-vignette" aria-hidden="true" />}
      {blackVoid && <div className="proj-black-void" aria-hidden="true" />}
      <div
        className={`proj-eyelid proj-eyelid--top ${eyelidState === "closed" ? "is-closed" : ""} ${eyelidState === "black-open" ? "is-opening" : ""}`}
        aria-hidden="true"
      />
      <div
        className={`proj-eyelid proj-eyelid--bottom ${eyelidState === "closed" ? "is-closed" : ""} ${eyelidState === "black-open" ? "is-opening" : ""}`}
        aria-hidden="true"
      />
      {rippleActive && <div className="proj-rainbow-ripple" aria-hidden="true" />}

      <div className="proj-hud">
        <div className="proj-hud__top">
          <div className="proj-meta-bar">
            <span className="proj-meta-item">
              <span className="proj-meta-label">v₀</span> {V0.toFixed(1)} m/s
            </span>
            <span className="proj-meta-sep" aria-hidden="true">·</span>
            <span className="proj-meta-item">
              <span className="proj-meta-label">m</span> {BALL_MASS} kg
            </span>
            <span className="proj-meta-sep" aria-hidden="true">·</span>
            <span className="proj-meta-item">
              <span className="proj-meta-label">Drag</span> −{dragLoss.toFixed(1)} m
            </span>
          </div>
          <span className="proj-hint">
            {phase === "ready"
              ? "Ready · Press Launch or Space"
              : phase === "flight"
                ? "Tracking RK4 drag flight"
                : phase === "impact"
                  ? "Slow-motion impact"
                  : "Grab & drag to move camera · Double-click to reset"}
          </span>
        </div>

        {phase === "aim" && (
          <aside ref={mathCardRef} className="proj-math-popup proj-math-popup--floating" aria-live="polite">
            <div className="proj-math-popup__head">
              <span>Trajectory</span>
              <span>θ = {angleDeg}°</span>
            </div>

            <div className="proj-eq-row">
              <span className="proj-eq-math">
                <i>H</i><sub>max</sub> = <i>y</i><sub>0</sub> +{" "}
                <span className="proj-frac">
                  <span><i>v</i><sub>0</sub><sup>2</sup> sin<sup>2</sup>({angleDeg}°)</span>
                  <span>2<i>g</i></span>
                </span>
              </span>
              <strong className="proj-eq-val proj-eq-val--green">
                {typedStep >= 1 ? `${stats.maxH.toFixed(2)} m` : "—"}
              </strong>
            </div>

            <div className="proj-eq-row">
              <span className="proj-eq-math">
                <i>R</i><sub>vac</sub> ≈{" "}
                <span className="proj-frac">
                  <span><i>v</i><sub>0</sub><sup>2</sup> sin({angleDeg * 2}°)</span>
                  <span><i>g</i></span>
                </span>
              </span>
              <strong className="proj-eq-val proj-eq-val--blue">
                {typedStep >= 2 ? `${stats.rangeVac.toFixed(2)} m` : "—"}
              </strong>
            </div>

            <div className="proj-eq-row">
              <span className="proj-eq-math">
                <i>R</i><sub>drag</sub>{" "}
                <span className="proj-eq-note">(RK4, <i>C</i><sub>d</sub> = 0.47)</span>
              </span>
              <strong className="proj-eq-val proj-eq-val--amber">
                {typedStep >= 3 ? `${stats.rangeDrag.toFixed(2)} m` : "—"}
              </strong>
            </div>
          </aside>
        )}

        {phase === "flight" && flightEq && (
          <aside ref={flightEqRef} className="proj-flight-eq proj-flight-eq--floating" key={flightEq} aria-live="polite">
            {flightEq === "forces" && (
              <span>
                <b>F</b><sub>net</sub> = <b>F</b><sub>g</sub> + <b>F</b><sub>d</sub>
              </span>
            )}
            {flightEq === "drag" && (
              <span>
                <b>F</b><sub>d</sub> = −½ <i>ρ</i> <i>C</i><sub>d</sub> <i>A</i> |<b>v</b>| <b>v</b>
              </span>
            )}
            {flightEq === "apex" && (
              <span>
                <i>v</i><sub>y</sub> = 0 → <i>H</i><sub>max</sub> = {stats.maxH.toFixed(2)} m
              </span>
            )}
          </aside>
        )}

        <div className="proj-hud__bottom">
          {phase === "aim" ? (
            <div className="proj-aim-control">
              <label htmlFor="proj-angle-slider" className="proj-aim-label">
                Angle
              </label>
              <input
                id="proj-angle-slider"
                className="proj-slider"
                type="range"
                min={18}
                max={72}
                step={1}
                value={angleDeg}
                style={{ "--pct": `${anglePct}%` } as React.CSSProperties}
                onChange={(e) => setClampedAngle(Number(e.target.value))}
              />
              <span className="proj-aim-value">{angleDeg}°</span>
              <div className="proj-angle-presets" role="group" aria-label="Common launch angles">
                {[30, 45, 60].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`proj-preset ${angleDeg === preset ? "is-active" : ""}`}
                    aria-pressed={angleDeg === preset}
                    onClick={() => setClampedAngle(preset)}
                  >
                    {preset}°
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="proj-aim-control">
              <span className="proj-aim-label">
                {phase === "flight" ? "In flight" : phase === "impact" ? "Range" : "Locked angle"}
              </span>
              <span className="proj-aim-value">
                {phase === "impact" ? `${stats.rangeDrag.toFixed(1)} m` : `${angleDeg}°`}
              </span>
            </div>
          )}

          <div className="proj-hud__actions">
            {phase === "aim" ? (
              <>
                <button type="button" className="proj-btn" onClick={triggerTestFire}>
                  Test arm
                </button>
                <button type="button" className="proj-btn proj-btn--primary" onClick={lockAngleAndPan}>
                  Lock angle
                </button>
              </>
            ) : phase === "ready" ? (
              <>
                <button type="button" className="proj-btn" onClick={backToAim}>
                  Back to aim
                </button>
                <button type="button" className="proj-btn proj-btn--primary" onClick={launchShot}>
                  Launch
                </button>
              </>
            ) : phase === "impact" ? null : (
              <button type="button" className="proj-btn" onClick={backToAim}>
                Back to aim
              </button>
            )}
            <button type="button" className="proj-btn" onClick={skipIntro}>
              Skip intro
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
