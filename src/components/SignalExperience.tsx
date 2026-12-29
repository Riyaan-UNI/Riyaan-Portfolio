import React, { useEffect, useRef, useState } from "react";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  energy: number;
  hitFlash: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

const PARTICLE_COUNT = 160;
const NECK_HALF_W = 0.11;
const BULB_HALF_W = 0.62;
const HALF_H = 0.96;

/**
 * Returns half-width of the hourglass glass wall at normalized y in [-HALF_H, +HALF_H].
 * Smooth pinched waist at y = 0 so particles accelerate and ricochet faster near the center.
 */
function glassHalfWidth(y: number): number {
  const ny = Math.min(1, Math.abs(y) / HALF_H);
  // Steep curve near the throat creates a crisp funnel neck
  const curve = Math.pow(ny, 1.45);
  return NECK_HALF_W + (BULB_HALF_W - NECK_HALF_W) * curve;
}

/**
 * Derivative d(halfWidth)/dy for accurate specular wall normals.
 */
function glassSlope(y: number): number {
  const eps = 0.002;
  return (glassHalfWidth(y + eps) - glassHalfWidth(y - eps)) / (2 * eps);
}

function createParticles(): Particle[] {
  const palette = ["#828fff", "#ffffff", "#4ade80", "#a5b4fc"];
  const list: Particle[] = [];
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const y = -0.18 - Math.random() * (HALF_H - 0.28);
    const maxW = Math.max(0.05, glassHalfWidth(y) - 0.05);
    const x = (Math.random() * 2 - 1) * maxW * 0.85;
    list.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 0.28,
      vy: (Math.random() - 0.5) * 0.08,
      r: 0.017 + Math.random() * 0.011,
      color: palette[i % palette.length],
      energy: 0.9 + Math.random() * 0.15,
      hitFlash: 0,
    });
  }
  return list;
}

function getPhaseLabel(bottomCount: number, isFlipping: boolean): string {
  if (isFlipping) return "SHIFTING CHAMBER · 180°";
  const ratio = bottomCount / PARTICLE_COUNT;
  if (ratio < 0.25) return "FUNNELING PARTICLES…";
  if (ratio < 0.72) return "THROAT RICHOCHET · HIGH VELOCITY";
  if (ratio < 0.98) return "SETTLING LOWER CHAMBER…";
  return "CHAMBER FULL · PREPARING SHIFT";
}

export default function SignalExperience() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [entered, setEntered] = useState(false);
  const [progress, setProgress] = useState(0);
  const [bottomCount, setBottomCount] = useState(0);
  const [impacts, setImpacts] = useState(0);
  const [flipping, setFlipping] = useState(false);
  const [hktTime, setHktTime] = useState("");
  const [fps, setFps] = useState<number | null>(null);
  const [replayCount, setReplayCount] = useState(0);

  const enteredRef = useRef(false);
  const resetSignalRef = useRef(0);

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

  // Repeat visits or reduced motion skip directly to hero while keeping the live hourglass
  useEffect(() => {
    const isReplay = replayCount > 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let alreadySeen = false;
    try {
      alreadySeen = sessionStorage.getItem("hourglass_entered_v1") === "1";
    } catch {}

    if (!isReplay && (reduced || alreadySeen)) {
      enteredRef.current = true;
      setEntered(true);
      setProgress(100);
      return;
    }

    enteredRef.current = false;
    setEntered(false);
    setProgress(0);
    setBottomCount(0);
    setImpacts(0);
    setFlipping(false);
    resetSignalRef.current += 1;

    // Hard safety net so nobody ever gets stuck on the loading screen
    const failsafe = window.setTimeout(() => {
      enteredRef.current = true;
      setEntered(true);
      try {
        sessionStorage.setItem("hourglass_entered_v1", "1");
      } catch {}
    }, 5200);

    return () => window.clearTimeout(failsafe);
  }, [replayCount]);

  // Listen for Cmd+K replay trigger
  useEffect(() => {
    const onReplay = () => setReplayCount((n) => n + 1);
    window.addEventListener("signal:replay", onReplay);
    return () => window.removeEventListener("signal:replay", onReplay);
  }, []);

  const skipLoader = () => {
    enteredRef.current = true;
    setEntered(true);
    setProgress(100);
    try {
      sessionStorage.setItem("hourglass_entered_v1", "1");
    } catch {}
  };

  const replayIntro = () => {
    try {
      sessionStorage.removeItem("hourglass_entered_v1");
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

  // Main Kinetic Hourglass Physics Engine (2D Canvas, exact glass-wall reflections)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 1;
    let height = 1;
    let dpr = 1;

    const resize = () => {
      const parent = canvas.parentElement;
      width = parent ? parent.clientWidth : window.innerWidth;
      height = parent ? parent.clientHeight : window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();
    window.addEventListener("resize", resize);

    let particles: Particle[] = createParticles();
    let sparks: Spark[] = [];
    let totalImpacts = 0;
    let lastSeenReset = resetSignalRef.current;

    // Flip / shift state
    let angle = 0; // current rotation radians
    let targetAngle = 0;
    let isFlipping = false;
    let settleTimer = 0;
    let cycleStart = performance.now();

    // Smooth horizontal shift: center during loader -> right side of hero on desktop
    let centerXOffset = 0;

    // Cursor repulsion in hourglass local space
    const pointer = { x: -999, y: -999, active: false };
    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
    };
    const onPointerLeave = () => {
      pointer.active = false;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave);

    let running = true;
    const onVisibility = () => {
      running = document.visibilityState === "visible";
    };
    document.addEventListener("visibilitychange", onVisibility);

    let rafId = 0;
    let lastTime = performance.now();
    let frameCount = 0;
    let lastFpsTick = lastTime;
    let lastUiTick = 0;

    const resetChamber = () => {
      particles = createParticles();
      sparks = [];
      totalImpacts = 0;
      angle = 0;
      targetAngle = 0;
      isFlipping = false;
      settleTimer = 0;
      cycleStart = performance.now();
    };

    const drawGlassOutline = (scale: number, isDark: boolean) => {
      const steps = 40;
      ctx.beginPath();
      // Right wall top -> bottom
      for (let i = 0; i <= steps; i++) {
        const y = -HALF_H + (i / steps) * (HALF_H * 2);
        const x = glassHalfWidth(y);
        if (i === 0) ctx.moveTo(x * scale, y * scale);
        else ctx.lineTo(x * scale, y * scale);
      }
      // Left wall bottom -> top
      for (let i = steps; i >= 0; i--) {
        const y = -HALF_H + (i / steps) * (HALF_H * 2);
        const x = -glassHalfWidth(y);
        ctx.lineTo(x * scale, y * scale);
      }
      ctx.closePath();

      // Subtle glass fill
      ctx.fillStyle = isDark ? "rgba(130, 143, 255, 0.045)" : "rgba(29, 78, 216, 0.035)";
      ctx.fill();

      ctx.lineWidth = 1.6;
      ctx.strokeStyle = isDark ? "rgba(247, 248, 248, 0.34)" : "rgba(26, 26, 26, 0.28)";
      ctx.stroke();

      // Crisp metallic top & bottom end caps
      const capW = (BULB_HALF_W + 0.08) * scale;
      const capH = 7;
      ctx.fillStyle = isDark ? "rgba(247, 248, 248, 0.72)" : "rgba(26, 26, 26, 0.65)";
      ctx.beginPath();
      ctx.roundRect(-capW, -HALF_H * scale - capH, capW * 2, capH, 3);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-capW, HALF_H * scale, capW * 2, capH, 3);
      ctx.fill();

      // Subtle center neck tick marks
      const neckX = NECK_HALF_W * scale;
      ctx.strokeStyle = isDark ? "rgba(74, 222, 128, 0.55)" : "rgba(29, 78, 216, 0.55)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-neckX - 16, 0);
      ctx.lineTo(-neckX - 4, 0);
      ctx.moveTo(neckX + 4, 0);
      ctx.lineTo(neckX + 16, 0);
      ctx.stroke();
    };

    const stepPhysics = (dt: number, cx: number, cy: number, scale: number) => {
      let inBottom = 0;

      // Convert cursor to hourglass local space
      const localPx = pointer.active ? (pointer.x - cx) / scale : -999;
      const localPy = pointer.active ? (pointer.y - cy) / scale : -999;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        if (!isFlipping) {
          // Stronger downward pull near the throat so particles whip through and ricochet faster
          const nearCenter = Math.max(0, 1 - Math.abs(p.y) / 0.34);
          const gravity = 1.25 + nearCenter * 2.1;
          p.vy += gravity * dt;

          // Subtle centering kick in the top funnel so particles don't stall on flat edges
          if (p.y < -0.02) {
            p.vx += -p.x * (0.45 + nearCenter * 0.9) * dt;
            // Extra lateral jitter inside the neck so wall-pings look energetic
            if (Math.abs(p.y) < 0.22) {
              p.vx += (Math.sin(i * 7.3 + performance.now() * 0.015) * 0.38) * dt;
            }
          }

          // Cursor repulsion inside hourglass
          if (pointer.active) {
            const dx = p.x - localPx;
            const dy = p.y - localPy;
            const distSq = dx * dx + dy * dy;
            if (distSq < 0.09 && distSq > 0.0001) {
              const dist = Math.sqrt(distSq);
              const force = (0.3 - dist) * 6.5 * dt;
              p.vx += (dx / dist) * force;
              p.vy += (dy / dist) * force;
            }
          }

          // Slight damping — lower in center so it zips, stronger near bottom floor so it settles
          const damp = p.y > 0.35 ? 0.992 : 0.998;
          p.vx *= damp;
          p.vy *= damp;

          p.x += p.vx * dt;
          p.y += p.vy * dt;

          // Clamp & bounce off curved left/right glass walls using exact analytical normal
          const maxW = glassHalfWidth(p.y) - p.r;
          if (Math.abs(p.x) > maxW) {
            const sign = p.x >= 0 ? 1 : -1;
            p.x = sign * maxW;

            const slope = glassSlope(p.y);
            // Inward wall normal vector
            let nx = -sign;
            let ny = sign * slope * sign;
            const len = Math.hypot(nx, ny) || 1;
            nx /= len;
            ny /= len;

            const dot = p.vx * nx + p.vy * ny;
            if (dot < 0) {
              // Fast energetic bounce in the center throat, slightly softer in bottom bulb
              const restitution = Math.abs(p.y) < 0.28 ? 0.9 : p.y > 0.45 ? 0.62 : 0.78;
              p.vx -= (1 + restitution) * dot * nx;
              p.vy -= (1 + restitution) * dot * ny;
              p.hitFlash = 1;
              totalImpacts++;

              if (sparks.length < 48 && Math.abs(dot) > 0.25) {
                sparks.push({
                  x: p.x,
                  y: p.y,
                  vx: nx * (0.25 + Math.random() * 0.25),
                  vy: (Math.random() - 0.5) * 0.25,
                  life: 1,
                  color: Math.abs(p.y) < 0.24 ? "#4ade80" : p.color,
                });
              }
            }
          }

          // Top cap bounce
          if (p.y < -HALF_H + p.r) {
            p.y = -HALF_H + p.r;
            if (p.vy < 0) {
              p.vy *= -0.6;
              p.hitFlash = 1;
              totalImpacts++;
            }
          }

          // Bottom floor bounce
          if (p.y > HALF_H - p.r) {
            p.y = HALF_H - p.r;
            if (Math.abs(p.vy) > 0.08) {
              p.vy *= -0.58;
              p.vx *= 0.9;
              p.hitFlash = 0.9;
              totalImpacts++;
            } else {
              p.vy = 0;
              p.vx *= 0.85;
            }
          }

          // Light anti-stacking separation for settled grains at bottom
          if (p.y > 0.65 && Math.abs(p.vx) < 0.05) {
            const targetSpread = Math.sin(i * 1.9) * (glassHalfWidth(p.y) - p.r) * 0.82;
            p.vx += (targetSpread - p.x) * 0.3 * dt;
          }
        }

        if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt * 4.5);
        if (p.y > 0.03) inBottom++;
      }

      // Update wall-impact sparks
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt * 3.8;
        if (s.life <= 0) sparks.splice(i, 1);
      }

      return inBottom;
    };

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      if (!running) {
        lastTime = now;
        return;
      }

      if (resetSignalRef.current !== lastSeenReset) {
        lastSeenReset = resetSignalRef.current;
        resetChamber();
      }

      const rawDt = (now - lastTime) * 0.001;
      const dt = Math.min(0.032, Math.max(0.001, rawDt));
      lastTime = now;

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

      // Compute responsive hourglass size and smooth horizontal shift
      const scale = Math.min(width * 0.32, height * 0.34, 240);
      const desiredOffset = width >= 960 && enteredRef.current ? width * 0.24 : 0;
      centerXOffset += (desiredOffset - centerXOffset) * 0.055;
      const cx = width * 0.5 + centerXOffset;
      const cy = height * 0.49;

      const inBottom = reduced ? PARTICLE_COUNT : stepPhysics(dt, cx, cy, scale);
      const pct = Math.round((inBottom / PARTICLE_COUNT) * 100);

      // Once every particle reaches bottom half (or cycle hits 4.2s), trigger the 180° shift!
      const elapsedCycle = (now - cycleStart) * 0.001;
      if (!reduced && !isFlipping && (inBottom >= PARTICLE_COUNT - 2 || elapsedCycle > 4.2)) {
        settleTimer += dt;
        if (settleTimer > 0.32) {
          isFlipping = true;
          targetAngle = angle + Math.PI;
          setFlipping(true);
        }
      }

      if (isFlipping) {
        const diff = targetAngle - angle;
        angle += diff * Math.min(1, dt * 6.5);
        if (Math.abs(diff) < 0.015) {
          angle = 0;
          targetAngle = 0;
          isFlipping = false;
          settleTimer = 0;
          cycleStart = now;
          setFlipping(false);

          // Mirror every particle vertically into the new top chamber with a slight bounce kick
          for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            p.y = -Math.abs(p.y);
            p.x = -p.x;
            p.vy = -0.18 + Math.random() * 0.22;
            p.vx = (Math.random() - 0.5) * 0.45;
          }

          // First completed drop & shift seamlessly reveals the hero!
          if (!enteredRef.current) {
            enteredRef.current = true;
            setEntered(true);
            try {
              sessionStorage.setItem("hourglass_entered_v1", "1");
            } catch {}
          }
        }
      }

      // Render frame
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);

      drawGlassOutline(scale, isDark);

      // Draw impact sparks
      for (let i = 0; i < sparks.length; i++) {
        const s = sparks[i];
        ctx.globalAlpha = Math.max(0, s.life * 0.85);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x * scale, s.y * scale, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Draw physics particles
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const px = p.x * scale;
        const py = p.y * scale;
        const radius = Math.max(2.3, p.r * scale);

        if (p.hitFlash > 0.15) {
          ctx.fillStyle = `rgba(74, 222, 128, ${p.hitFlash * 0.45})`;
          ctx.beginPath();
          ctx.arc(px, py, radius * 2.1, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle =
          !isDark && p.color === "#ffffff"
            ? "#1d4ed8"
            : p.hitFlash > 0.3
              ? "#4ade80"
              : p.color;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      ctx.restore();

      // Throttle React telemetry updates to ~12 Hz so canvas stays locked at 60 FPS
      if (now - lastUiTick > 80) {
        lastUiTick = now;
        setBottomCount(inBottom);
        setProgress(pct);
        setImpacts(totalImpacts);
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <section
      className={`signal-stage studio-grid-bg ${entered ? "is-entered" : ""}`}
      aria-labelledby="studio-hero-title"
    >
      <canvas ref={canvasRef} className="signal-canvas" aria-hidden="true" />
      <div className="signal-vignette" aria-hidden="true" />

      {!entered && (
        <div className="signal-loader signal-loader--hourglass" role="status" aria-live="polite">
          <div className="signal-loader__top-hud">
            <span className="signal-loader__spec">
              KINETIC HOURGLASS · {PARTICLE_COUNT} PARTICLES · IMPACTS: {impacts}
            </span>
          </div>

          <div className="signal-loader__bottom-hud">
            <div className="signal-loader__readout">
              <span className="signal-loader__pct">{String(progress).padStart(3, "0")}</span>
              <span className="signal-loader__unit">%</span>
            </div>
            <div className="signal-loader__bar" aria-hidden="true">
              <span style={{ width: `${progress}%` }} />
            </div>
            <p className="signal-loader__phase">
              {bottomCount}/{PARTICLE_COUNT} · {getPhaseLabel(bottomCount, flipping)}
            </p>
            <button type="button" className="signal-loader__skip" onClick={skipLoader}>
              Skip intro [ESC]
            </button>
          </div>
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
            data-playful="Full-stack web apps, kinetic physics sandboxes, and interactive explainers—built to stay fast under the hood and obvious on screen."
            data-pro="Computer science student focused on full-stack web engineering, real-time browser physics, and clear interfaces for technical subjects."
          >
            Full-stack web apps, kinetic physics sandboxes, and interactive explainers—built to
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
            HOURGLASS · {impacts} WALL HITS{fps ? ` · ${fps} FPS` : ""}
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
