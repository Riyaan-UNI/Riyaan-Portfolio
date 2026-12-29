import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";

const PHASES = [
  { max: 36, label: "ALLOCATING VERTEX BUFFERS…" },
  { max: 76, label: "SOLVING T(2,3) MANIFOLD…" },
  { max: 100, label: "SIGNAL LOCKED." },
];

const PARTICLE_COUNT = 2400;

function getPhaseLabel(p: number): string {
  return PHASES.find((phase) => p <= phase.max)?.label ?? "SIGNAL LOCKED.";
}

function createParticleTexture(): THREE.CanvasTexture | null {
  try {
    const size = 64;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, "rgba(255, 255, 255, 1)");
    g.addColorStop(0.35, "rgba(255, 255, 255, 0.85)");
    g.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  } catch {
    return null;
  }
}

export default function SignalExperience() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [entered, setEntered] = useState(false);
  const [hktTime, setHktTime] = useState("");
  const [fps, setFps] = useState<number | null>(null);
  const [replayCount, setReplayCount] = useState(0);
  const progressRef = useRef(0);
  const enteredRef = useRef(false);

  // Live Hong Kong clock (UTC+8)
  useEffect(() => {
    const updateClock = () => {
      try {
        const formatted = new Intl.DateTimeFormat("en-GB", {
          timeZone: "Asia/Hong_Kong",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        }).format(new Date());
        setHktTime(`${formatted} HKT`);
      } catch {
        setHktTime("HKT");
      }
    };
    updateClock();
    const id = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Listen for Cmd+K palette replay trigger
  useEffect(() => {
    const onReplay = () => setReplayCount((n) => n + 1);
    window.addEventListener("signal:replay", onReplay);
    return () => window.removeEventListener("signal:replay", onReplay);
  }, []);

  // Convergence loader sequence (skips on repeat visits/reduced-motion unless replayed)
  useEffect(() => {
    const isReplay = replayCount > 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let alreadySeen = false;
    try {
      alreadySeen = sessionStorage.getItem("signal_entered_v2") === "1";
    } catch {}

    if (!isReplay && (reduced || alreadySeen)) {
      progressRef.current = 100;
      enteredRef.current = true;
      setProgress(100);
      setEntered(true);
      return;
    }

    progressRef.current = 0;
    enteredRef.current = false;
    setProgress(0);
    setEntered(false);

    const start = performance.now();
    const duration = 1550;
    let raf = 0;
    let finishTimer = 0;

    // Hard failsafe so the loader can never trap the viewport
    const safetyTimer = window.setTimeout(() => {
      progressRef.current = 100;
      enteredRef.current = true;
      setProgress(100);
      setEntered(true);
    }, duration + 900);

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const pct = Math.round(eased * 100);
      progressRef.current = pct;
      setProgress(pct);

      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        finishTimer = window.setTimeout(() => {
          enteredRef.current = true;
          setEntered(true);
          try {
            sessionStorage.setItem("signal_entered_v2", "1");
          } catch {}
        }, 200);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(finishTimer);
      window.clearTimeout(safetyTimer);
    };
  }, [replayCount]);

  const skipLoader = () => {
    progressRef.current = 100;
    enteredRef.current = true;
    setProgress(100);
    setEntered(true);
    try {
      sessionStorage.setItem("signal_entered_v2", "1");
    } catch {}
  };

  const replayIntro = () => {
    try {
      sessionStorage.removeItem("signal_entered_v2");
    } catch {}
    window.scrollTo({ top: 0, behavior: "smooth" });
    setReplayCount((n) => n + 1);
  };

  const openCmdPalette = () => {
    window.dispatchEvent(new CustomEvent("cmd:open"));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!enteredRef.current && (e.key === "Escape" || e.key === "Enter" || e.key === " ")) {
        skipLoader();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Three.js glowing particle field: Chaos -> T(2,3) Torus Knot -> Orbital Hero
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 0.2, 6.0);

    const chaos = new Float32Array(PARTICLE_COUNT * 3);
    const target = new Float32Array(PARTICLE_COUNT * 3);
    const current = new Float32Array(PARTICLE_COUNT * 3);
    const colors = new Float32Array(PARTICLE_COUNT * 3);

    const colorA = new THREE.Color("#828fff");
    const colorB = new THREE.Color("#ffffff");
    const colorC = new THREE.Color("#4ade80");
    const tempColor = new THREE.Color();

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const r = 2.6 + Math.random() * 5.0;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      chaos[i3] = r * Math.sin(phi) * Math.cos(theta);
      chaos[i3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      chaos[i3 + 2] = r * Math.cos(phi);

      const u = (i / PARTICLE_COUNT) * Math.PI * 2 * 3;
      const p = 2;
      const q = 3;
      const k = 1.6 + 0.52 * Math.cos(q * u);
      const jitter = (Math.random() - 0.5) * 0.2;
      target[i3] = k * Math.cos(p * u) + jitter;
      target[i3 + 1] = k * Math.sin(p * u) + jitter * 0.8;
      target[i3 + 2] = 0.72 * Math.sin(q * u) + (Math.random() - 0.5) * 0.24;

      current[i3] = chaos[i3];
      current[i3 + 1] = chaos[i3 + 1];
      current[i3 + 2] = chaos[i3 + 2];

      const mix = i / PARTICLE_COUNT;
      if (mix < 0.55) {
        tempColor.copy(colorA).lerp(colorB, mix / 0.55);
      } else {
        tempColor.copy(colorB).lerp(colorC, (mix - 0.55) / 0.45);
      }
      colors[i3] = tempColor.r;
      colors[i3 + 1] = tempColor.g;
      colors[i3 + 2] = tempColor.b;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(current, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const particleTexture = createParticleTexture();
    const material = new THREE.PointsMaterial({
      size: 0.085,
      map: particleTexture ?? undefined,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });

    const points = new THREE.Points(geometry, material);
    scene.add(points);

    const haloGeo = new THREE.RingGeometry(2.35, 2.375, 96);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0x828fff,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    const halo = new THREE.Mesh(haloGeo, haloMat);
    halo.rotation.x = Math.PI * 0.38;
    scene.add(halo);

    const resize = () => {
      const parent = canvas.parentElement;
      const width = parent ? parent.clientWidth : window.innerWidth;
      const height = parent ? parent.clientHeight : window.innerHeight;
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    resize();
    window.addEventListener("resize", resize);

    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    const onPointerMove = (e: PointerEvent) => {
      pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.ty = -(e.clientY / window.innerHeight) * 2 + 1;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    let running = true;
    const onVisibility = () => {
      running = document.visibilityState === "visible";
    };
    document.addEventListener("visibilitychange", onVisibility);

    let rafId = 0;
    const startTime = performance.now();
    let frameCount = 0;
    let lastFpsTick = startTime;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      if (!running) return;

      const now = performance.now();
      const elapsed = (now - startTime) * 0.001;
      frameCount++;
      if (now - lastFpsTick >= 1000) {
        setFps(Math.round((frameCount * 1000) / (now - lastFpsTick)));
        frameCount = 0;
        lastFpsTick = now;
      }

      const isDark =
        document.documentElement.dataset.theme === "dark" ||
        (document.documentElement.dataset.theme !== "light" &&
          window.matchMedia("(prefers-color-scheme: dark)").matches);

      material.opacity = isDark ? 0.9 : 0.72;
      material.blending = isDark ? THREE.AdditiveBlending : THREE.NormalBlending;
      haloMat.opacity = isDark ? 0.2 : 0.14;

      const converge = Math.min(1, progressRef.current / 100);
      const ease = 1 - Math.pow(1 - converge, 3);
      const posAttr = geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        const i3 = i * 3;
        const breathe = enteredRef.current ? Math.sin(elapsed * 0.9 + i * 0.015) * 0.035 : 0;
        arr[i3] = chaos[i3] + (target[i3] - chaos[i3]) * ease + breathe;
        arr[i3 + 1] = chaos[i3 + 1] + (target[i3 + 1] - chaos[i3 + 1]) * ease + breathe;
        arr[i3 + 2] = chaos[i3 + 2] + (target[i3 + 2] - chaos[i3 + 2]) * ease;
      }
      posAttr.needsUpdate = true;

      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;

      const targetOffsetX = window.innerWidth >= 960 && enteredRef.current ? 1.65 : 0;
      points.position.x += (targetOffsetX - points.position.x) * 0.04;
      halo.position.x = points.position.x;

      if (!reduced) {
        points.rotation.y = elapsed * 0.18 + pointer.x * 0.35;
        points.rotation.x = Math.sin(elapsed * 0.22) * 0.18 - pointer.y * 0.25;
        halo.rotation.z = -elapsed * 0.09;
      }

      renderer.render(scene, camera);
    };

    if (reduced) {
      progressRef.current = 100;
      const posAttr = geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < PARTICLE_COUNT * 3; i++) arr[i] = target[i];
      posAttr.needsUpdate = true;
      if (window.innerWidth >= 960) points.position.x = 1.65;
      renderer.render(scene, camera);
    } else {
      animate();
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
      geometry.dispose();
      material.dispose();
      particleTexture?.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <section className={`signal-stage studio-grid-bg ${entered ? "is-entered" : ""}`} aria-labelledby="studio-hero-title">
      <canvas ref={canvasRef} className="signal-canvas" aria-hidden="true" />
      <div className="signal-vignette" aria-hidden="true" />

      {!entered && (
        <div className="signal-loader" role="status" aria-live="polite">
          <p className="signal-loader__spec">THREE.JS · {PARTICLE_COUNT.toLocaleString()} PTS · T(2,3) KNOT</p>
          <div className="signal-loader__readout">
            <span className="signal-loader__pct">{String(progress).padStart(3, "0")}</span>
            <span className="signal-loader__unit">%</span>
          </div>
          <div className="signal-loader__bar" aria-hidden="true">
            <span style={{ width: `${progress}%` }} />
          </div>
          <p className="signal-loader__phase">{getPhaseLabel(progress)}</p>
          <button type="button" className="signal-loader__skip" onClick={skipLoader}>
            Skip intro [ESC]
          </button>
        </div>
      )}

      <div className="studio-shell signal-hero">
        <div className="signal-hero__copy">
          <p className="signal-eyebrow">
            <span className="signal-pulse" aria-hidden="true" />
            SYS:READY · P M Riyaan · CS @ HK
          </p>

          <h1 id="studio-hero-title" className="signal-headline">
            Engineering <em>interfaces</em> for complex systems.
          </h1>

          <p
            className="signal-lede"
            data-playful="Full-stack web apps, WebGL physics sandboxes, and interactive explainers—built to stay fast under the hood and obvious on screen."
            data-pro="Computer science student focused on full-stack web engineering, real-time WebGL graphics, and clear interfaces for technical subjects."
          >
            Full-stack web apps, WebGL physics sandboxes, and interactive explainers—built to
            stay fast under the hood and obvious on screen.
          </p>

          <div className="signal-actions">
            <a className="studio-btn studio-btn--primary" href="#work">
              Inspect builds <span aria-hidden="true">↓</span>
            </a>
            <a className="studio-btn" href="/lab/">
              Open 3D Lab <span aria-hidden="true">↗</span>
            </a>
            <button type="button" className="studio-btn" onClick={openCmdPalette}>
              Commands <kbd className="cmd-kbd">⌘K</kbd>
            </button>
          </div>
        </div>

        <div className="signal-bottom-bar">
          <span className="signal-meta">{hktTime || "HKT"}</span>
          <span className="signal-meta">
            WEBGL · {PARTICLE_COUNT} PTS{fps ? ` · ${fps} FPS` : ""}
          </span>
          <div className="signal-bottom-bar__actions">
            <button type="button" className="signal-replay-btn" onClick={replayIntro}>
              Replay intro ↺
            </button>
            <a href="#work" className="signal-scroll-cue">Scroll ↓</a>
          </div>
        </div>
      </div>
    </section>
  );
}
