import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";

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
  targetMark: 0xd29922, // Warm amber (Expected impact marker)
  pad: 0x21262d,
  padEdge: 0x58a6ff,
};

const PIXEL_SCALE = 2; // Integer downscale factor for crisp arcade pixels

function makeLabelSprite(text: string, color: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 48;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = "bold 24px ui-monospace, 'Cascadia Code', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(13, 17, 23, 0.85)";
    ctx.fillRect(16, 8, 128, 32);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 8, 128, 32);
    ctx.fillStyle = color;
    ctx.fillText(text, 80, 25);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.NearestFilter;
  texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;

  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(2.6, 0.78, 1);
  return sprite;
}

export default function ProjectileIntro() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [entered, setEntered] = useState(false);

  const skipIntro = () => {
    setEntered(true);
    try {
      sessionStorage.setItem("projectile_skipped_v1", "1");
    } catch {}
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!entered && e.key === "Escape") skipIntro();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [entered]);

  // Task 1: Theme-locked Three.js Coordinate Graph & Pixelated Arcade Stage
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false, // Crisp pixelated retro arcade edges
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(1);
    renderer.setClearColor(PALETTE.bg, 1);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(PALETTE.bg);
    scene.fog = new THREE.Fog(PALETTE.fog, 36, 78);

    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 140);
    // Task 1 framing: wide side-profile view overlooking the coordinate graph
    const baseCam = { x: 14.5, y: 7.5, z: 25.5 };
    camera.position.set(baseCam.x, baseCam.y, baseCam.z);
    camera.lookAt(14, 5.2, 0);

    // Subtle studio lighting (ready for Task 2 catapult & Task 3 bowling ball)
    const ambient = new THREE.AmbientLight(0xd8e6ff, 0.85);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0x58a6ff, 1.35);
    keyLight.position.set(18, 22, 16);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x3fb950, 0.7);
    rimLight.position.set(-10, 12, -14);
    scene.add(rimLight);

    // Floor slab
    const floorGeo = new THREE.PlaneGeometry(80, 36);
    const floorMat = new THREE.MeshBasicMaterial({ color: PALETTE.floor });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(16, -0.02, 0);
    scene.add(floor);

    // Horizontal coordinate grid (Range X: 0..40m, Depth Z: -8..+8m)
    const groundPoints: number[] = [];
    const majorPoints: number[] = [];
    for (let x = -4; x <= 40; x++) {
      const target = x % 5 === 0 ? majorPoints : groundPoints;
      target.push(x, 0, -8, x, 0, 8);
    }
    for (let z = -8; z <= 8; z++) {
      const target = z % 4 === 0 ? majorPoints : groundPoints;
      target.push(-4, 0, z, 40, 0, z);
    }

    const minorGridGeo = new THREE.BufferGeometry();
    minorGridGeo.setAttribute("position", new THREE.Float32BufferAttribute(groundPoints, 3));
    const minorGridMat = new THREE.LineBasicMaterial({ color: PALETTE.gridMinor });
    scene.add(new THREE.LineSegments(minorGridGeo, minorGridMat));

    const majorGridGeo = new THREE.BufferGeometry();
    majorGridGeo.setAttribute("position", new THREE.Float32BufferAttribute(majorPoints, 3));
    const majorGridMat = new THREE.LineBasicMaterial({ color: PALETTE.gridMajor });
    scene.add(new THREE.LineSegments(majorGridGeo, majorGridMat));

    // Vertical altitude backdrop grid at z = -4 (Height Y: 0..18m)
    const wallMinor: number[] = [];
    const wallMajor: number[] = [];
    for (let x = 0; x <= 35; x++) {
      const target = x % 5 === 0 ? wallMajor : wallMinor;
      target.push(x, 0, -4, x, 18, -4);
    }
    for (let y = 0; y <= 18; y++) {
      const target = y % 5 === 0 ? wallMajor : wallMinor;
      target.push(0, y, -4, 35, y, -4);
    }

    const wallMinorGeo = new THREE.BufferGeometry();
    wallMinorGeo.setAttribute("position", new THREE.Float32BufferAttribute(wallMinor, 3));
    scene.add(new THREE.LineSegments(wallMinorGeo, new THREE.LineBasicMaterial({ color: 0x161b22 })));

    const wallMajorGeo = new THREE.BufferGeometry();
    wallMajorGeo.setAttribute("position", new THREE.Float32BufferAttribute(wallMajor, 3));
    scene.add(new THREE.LineSegments(wallMajorGeo, new THREE.LineBasicMaterial({ color: 0x2a313c })));

    // Primary axes: X (Range - Steel Blue) & Y (Height - Terminal Green)
    const xAxisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-2, 0.02, 0),
      new THREE.Vector3(38, 0.02, 0),
    ]);
    scene.add(new THREE.Line(xAxisGeo, new THREE.LineBasicMaterial({ color: PALETTE.axisX })));

    const yAxisGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, -4),
      new THREE.Vector3(0, 18.5, -4),
    ]);
    scene.add(new THREE.Line(yAxisGeo, new THREE.LineBasicMaterial({ color: PALETTE.axisY })));

    // Launch pad placeholder at origin (0, 0, 0) — Task 2 mounts the 3D Catapult here
    const padGeo = new THREE.BoxGeometry(3.2, 0.24, 3.0);
    const padMat = new THREE.MeshStandardMaterial({
      color: PALETTE.pad,
      roughness: 0.72,
      metalness: 0.35,
    });
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.set(0, 0.12, 0);
    scene.add(pad);

    const padEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(padGeo),
      new THREE.LineBasicMaterial({ color: PALETTE.padEdge }),
    );
    padEdges.position.copy(pad.position);
    scene.add(padEdges);

    // Distant target plane marker at x = 28m (Task 7 mounts the shatterable glass artwork here)
    const markerGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(28, 0.03, -3.5),
      new THREE.Vector3(28, 0.03, 3.5),
    ]);
    scene.add(new THREE.Line(markerGeo, new THREE.LineBasicMaterial({ color: PALETTE.targetMark })));

    // Subtle wireframe outline preview showing where the giant glass mural will stand
    const frameGeo = new THREE.BoxGeometry(0.18, 7.6, 13.5);
    const frameEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(frameGeo),
      new THREE.LineDashedMaterial({ color: PALETTE.targetMark, dashSize: 0.6, gapSize: 0.35 }),
    );
    frameEdges.computeLineDistances();
    frameEdges.position.set(28, 4.0, 0);
    scene.add(frameEdges);

    // Distance & height tick labels (pixel-crisp sprites)
    const rangeMarks = [5, 10, 15, 20, 25, 28, 30];
    for (const m of rangeMarks) {
      const sprite = makeLabelSprite(m === 28 ? "TARGET 28m" : `${m}m`, m === 28 ? "#d29922" : "#58a6ff");
      sprite.position.set(m, 0.55, 2.2);
      if (m === 28) sprite.scale.set(3.4, 0.85, 1);
      scene.add(sprite);
    }
    for (const h of [5, 10, 15]) {
      const sprite = makeLabelSprite(`${h}m`, "#3fb950");
      sprite.position.set(-1.7, h, -4);
      scene.add(sprite);
    }

    const resize = () => {
      const parent = canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      // Render at lower internal resolution for sharp retro pixelated arcade aesthetic
      renderer.setSize(
        Math.max(320, Math.round(w / PIXEL_SCALE)),
        Math.max(180, Math.round(h / PIXEL_SCALE)),
        false,
      );
    };
    resize();
    window.addEventListener("resize", resize);

    // Subtle pointer parallax so the stage feels responsive immediately
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointerMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    let rafId = 0;
    const startTime = performance.now();
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = (performance.now() - startTime) * 0.001;

      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;

      camera.position.x = baseCam.x + Math.sin(t * 0.35) * 0.55 + pointer.x * 1.1;
      camera.position.y = baseCam.y + Math.sin(t * 0.25) * 0.2 + pointer.y * 0.55;
      camera.lookAt(14, 5.2, 0);

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      floorGeo.dispose();
      floorMat.dispose();
      minorGridGeo.dispose();
      minorGridMat.dispose();
      majorGridGeo.dispose();
      majorGridMat.dispose();
      wallMinorGeo.dispose();
      wallMajorGeo.dispose();
      xAxisGeo.dispose();
      yAxisGeo.dispose();
      padGeo.dispose();
      padMat.dispose();
      frameGeo.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <section
      className="proj-stage"
      aria-label="Projectile Motion Intro Stage"
      data-theme-locked="dark"
    >
      <canvas ref={canvasRef} className="proj-canvas" aria-hidden="true" />

      <div className="proj-hud">
        <div className="proj-hud__top">
          <span className="proj-badge proj-badge--blue">TASK 01 / 07 · COORDINATE GRAPH</span>
          <span className="proj-badge proj-badge--green">X: RANGE 0–35M · Y: HEIGHT 0–18M</span>
          <span className="proj-badge proj-badge--amber">TARGET: 28M · PIXEL 2×</span>
        </div>

        <div className="proj-hud__center">
          {entered ? (
            <div className="proj-ready-card">
              <p className="proj-ready-card__kicker">STAGE READY · THEME-LOCKED (#0D1117)</p>
              <h1>P M Riyaan</h1>
              <p>Projectile stage initialized. Scroll below for shipped work or hit Replay to view the graph.</p>
              <div className="proj-ready-card__actions">
                <a className="proj-btn proj-btn--primary" href="#work">
                  See actual work ↓
                </a>
                <a className="proj-btn" href="/lab/">
                  Open 3D Lab (Hourglass) ↗
                </a>
                <button type="button" className="proj-btn" onClick={() => setEntered(false)}>
                  Inspect Task 1 Stage ↺
                </button>
              </div>
            </div>
          ) : null}
        </div>

        <div className="proj-hud__bottom">
          <span className="proj-meta">ORIGIN (0,0) = LAUNCH PAD · NEXT: TASK 2 (3D CATAPULT)</span>
          <div className="proj-hud__actions">
            {!entered && (
              <button type="button" className="proj-btn" onClick={skipIntro}>
                Skip to site [ESC]
              </button>
            )}
            <a href="#work" className="proj-btn proj-btn--primary">
              Scroll to portfolio ↓
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
