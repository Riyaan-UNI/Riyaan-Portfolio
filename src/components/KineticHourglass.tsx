import React, { useEffect, useRef, useState } from "react";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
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

const PARTICLE_COUNT = 140;
const NECK_HALF_W = 0.11;
const BULB_HALF_W = 0.62;
const HALF_H = 0.96;

function glassHalfWidth(y: number): number {
  const ny = Math.min(1, Math.abs(y) / HALF_H);
  return NECK_HALF_W + (BULB_HALF_W - NECK_HALF_W) * Math.pow(ny, 1.45);
}

function glassSlope(y: number): number {
  const eps = 0.002;
  return (glassHalfWidth(y + eps) - glassHalfWidth(y - eps)) / (2 * eps);
}

function createParticles(): Particle[] {
  const palette = ["#58a6ff", "#e6edf3", "#3fb950", "#d29922"];
  const list: Particle[] = [];
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const y = -0.18 - Math.random() * (HALF_H - 0.28);
    const maxW = Math.max(0.05, glassHalfWidth(y) - 0.05);
    list.push({
      x: (Math.random() * 2 - 1) * maxW * 0.85,
      y,
      vx: (Math.random() - 0.5) * 0.28,
      vy: (Math.random() - 0.5) * 0.08,
      r: 0.018 + Math.random() * 0.01,
      color: palette[i % palette.length],
      hitFlash: 0,
    });
  }
  return list;
}

export default function KineticHourglass() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [impacts, setImpacts] = useState(0);
  const [bottomCount, setBottomCount] = useState(0);
  const [flipping, setFlipping] = useState(false);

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
      width = parent ? parent.clientWidth : 480;
      height = parent ? parent.clientHeight : 380;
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
    let angle = 0;
    let targetAngle = 0;
    let isFlipping = false;
    let settleTimer = 0;
    let cycleStart = performance.now();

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
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerleave", onPointerLeave);

    let rafId = 0;
    let lastTime = performance.now();
    let lastUi = 0;

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;

      const scale = Math.min(width * 0.36, height * 0.4, 155);
      const cx = width * 0.5;
      const cy = height * 0.5;
      const localPx = pointer.active ? (pointer.x - cx) / scale : -999;
      const localPy = pointer.active ? (pointer.y - cy) / scale : -999;

      let inBottom = 0;
      if (!reduced) {
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          if (!isFlipping) {
            const nearCenter = Math.max(0, 1 - Math.abs(p.y) / 0.34);
            p.vy += (1.25 + nearCenter * 2.1) * dt;
            if (p.y < -0.02) {
              p.vx += -p.x * (0.45 + nearCenter * 0.9) * dt;
              if (Math.abs(p.y) < 0.22) {
                p.vx += Math.sin(i * 7.3 + now * 0.015) * 0.38 * dt;
              }
            }
            if (pointer.active) {
              const dx = p.x - localPx;
              const dy = p.y - localPy;
              const dSq = dx * dx + dy * dy;
              if (dSq < 0.09 && dSq > 0.0001) {
                const d = Math.sqrt(dSq);
                const f = (0.3 - d) * 6.5 * dt;
                p.vx += (dx / d) * f;
                p.vy += (dy / d) * f;
              }
            }
            const damp = p.y > 0.35 ? 0.992 : 0.998;
            p.vx *= damp;
            p.vy *= damp;
            p.x += p.vx * dt;
            p.y += p.vy * dt;

            const maxW = glassHalfWidth(p.y) - p.r;
            if (Math.abs(p.x) > maxW) {
              const sign = p.x >= 0 ? 1 : -1;
              p.x = sign * maxW;
              const slope = glassSlope(p.y);
              let nx = -sign;
              let ny = slope;
              const len = Math.hypot(nx, ny) || 1;
              nx /= len;
              ny /= len;
              const dot = p.vx * nx + p.vy * ny;
              if (dot < 0) {
                const e = Math.abs(p.y) < 0.28 ? 0.9 : p.y > 0.45 ? 0.62 : 0.78;
                p.vx -= (1 + e) * dot * nx;
                p.vy -= (1 + e) * dot * ny;
                p.hitFlash = 1;
                totalImpacts++;
                if (sparks.length < 36 && Math.abs(dot) > 0.25) {
                  sparks.push({
                    x: p.x,
                    y: p.y,
                    vx: nx * (0.25 + Math.random() * 0.22),
                    vy: (Math.random() - 0.5) * 0.22,
                    life: 1,
                    color: Math.abs(p.y) < 0.24 ? "#3fb950" : p.color,
                  });
                }
              }
            }

            if (p.y < -HALF_H + p.r) {
              p.y = -HALF_H + p.r;
              if (p.vy < 0) {
                p.vy *= -0.6;
                p.hitFlash = 1;
                totalImpacts++;
              }
            }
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
            if (p.y > 0.65 && Math.abs(p.vx) < 0.05) {
              const targetX = Math.sin(i * 1.9) * (glassHalfWidth(p.y) - p.r) * 0.82;
              p.vx += (targetX - p.x) * 0.3 * dt;
            }
          }
          if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt * 4.5);
          if (p.y > 0.03) inBottom++;
        }

        for (let i = sparks.length - 1; i >= 0; i--) {
          const s = sparks[i];
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.life -= dt * 3.8;
          if (s.life <= 0) sparks.splice(i, 1);
        }

        const elapsed = (now - cycleStart) * 0.001;
        if (!isFlipping && (inBottom >= PARTICLE_COUNT - 2 || elapsed > 4.2)) {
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
            for (const p of particles) {
              p.y = -Math.abs(p.y);
              p.x = -p.x;
              p.vy = -0.18 + Math.random() * 0.22;
              p.vx = (Math.random() - 0.5) * 0.45;
            }
          }
        }
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = "#0d1117";
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);

      // Hourglass outline
      ctx.beginPath();
      for (let i = 0; i <= 36; i++) {
        const y = -HALF_H + (i / 36) * (HALF_H * 2);
        const x = glassHalfWidth(y);
        if (i === 0) ctx.moveTo(x * scale, y * scale);
        else ctx.lineTo(x * scale, y * scale);
      }
      for (let i = 36; i >= 0; i--) {
        const y = -HALF_H + (i / 36) * (HALF_H * 2);
        ctx.lineTo(-glassHalfWidth(y) * scale, y * scale);
      }
      ctx.closePath();
      ctx.fillStyle = "rgba(88, 166, 255, 0.05)";
      ctx.fill();
      ctx.strokeStyle = "rgba(230, 237, 243, 0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const capW = (BULB_HALF_W + 0.08) * scale;
      ctx.fillStyle = "rgba(230, 237, 243, 0.72)";
      ctx.fillRect(-capW, -HALF_H * scale - 6, capW * 2, 6);
      ctx.fillRect(-capW, HALF_H * scale, capW * 2, 6);

      for (const s of sparks) {
        ctx.globalAlpha = Math.max(0, s.life);
        ctx.fillStyle = s.color;
        ctx.beginPath();
        ctx.arc(s.x * scale, s.y * scale, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      for (const p of particles) {
        const px = p.x * scale;
        const py = p.y * scale;
        const r = Math.max(2.2, p.r * scale);
        ctx.fillStyle = p.hitFlash > 0.3 ? "#3fb950" : p.color;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      ctx.restore();

      if (now - lastUi > 100) {
        lastUi = now;
        setImpacts(totalImpacts);
        setBottomCount(inBottom);
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return (
    <div className="lab-stage" style={{ margin: 0, background: "#0d1117", borderColor: "#30363d", color: "#e6edf3" }}>
      <div className="lab-stage__header" style={{ marginBottom: "1rem" }}>
        <div>
          <p className="mono" style={{ color: "#58a6ff" }}>EX_04 · KINETIC HOURGLASS</p>
          <p style={{ color: "#8b949e", fontSize: "0.875rem" }}>
            Analytical wall normals, neck acceleration, and automatic 180° chamber flip. Hover inside to push grains.
          </p>
        </div>
        <p className="mono" style={{ color: "#3fb950" }}>
          {flipping ? "SHIFTING 180°" : `${bottomCount}/${PARTICLE_COUNT} · ${impacts} HITS`}
        </p>
      </div>
      <div style={{ height: "22rem", borderRadius: "0.65rem", overflow: "hidden", border: "1px solid #30363d" }}>
        <canvas ref={canvasRef} style={{ display: "block", width: "100%", height: "100%" }} />
      </div>
    </div>
  );
}
