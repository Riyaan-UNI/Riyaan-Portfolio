import { useEffect, useRef, useState, type MouseEvent } from "react";

type JourneyStep = {
  id: string;
  num: string;
  label: string;
  year: string;
  title: string;
  body: string;
  tags: string[];
};

const JOURNEY: JourneyStep[] = [
  {
    id: "foundations",
    num: "01",
    label: "Foundations",
    year: "Hong Kong",
    title: "Starting with how systems think.",
    body: "Studying computer science in Hong Kong meant splitting time between core theory and building things people actually want to touch. The habit stuck: make the engineering solid underneath, then strip away the friction on top.",
    tags: ["Computer Science", "Systems Thinking", "Algorithms"],
  },
  {
    id: "science-legible",
    num: "02",
    label: "Making Ideas Legible",
    year: "CCST9077",
    title: "Turning abstract physics into case files.",
    body: "With the Quantum Lost & Found Bureau and Quantum Atlas, I worked on interactive web builds, video editing, and the Qubi mascot—framing measurement, entanglement, and no-cloning as Prediction → Test → Finding investigations.",
    tags: ["React 19", "TypeScript", "Motion", "Storytelling"],
  },
  {
    id: "harbour",
    num: "03",
    label: "Real-World Prototyping",
    year: "Full-Stack",
    title: "Building Harbour for week one in a new city.",
    body: "Harbour started from the small, urgent questions international students hit when landing in Hong Kong. I built features across the dashboard, translation, chat, profile views, and Scam Shield practice—plus deployment and test fixes.",
    tags: ["React", "TypeScript", "Express", "Vite"],
  },
  {
    id: "now",
    num: "04",
    label: "Now",
    year: "2026",
    title: "Tactile web software with zero filler.",
    body: "This portfolio brings the whole stack together: Astro SSR, Turso/libSQL persistence, Vercel Blob uploads, and Three.js physics—like the projectile intro you saw on the way in. Always open to thoughtful builds, internships, and conversations.",
    tags: ["Astro", "Three.js", "libSQL", "UI Craft"],
  },
];

const PLACEHOLDER_EMAIL = "hello@riyaan.dev";
const GITHUB_URL = "https://github.com/Riyaan-UNI";
const LINKEDIN_SLUG = "/in/patan-mohammed-riyaan";

function playThudSound() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;

    // Low body impact
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.22);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);

    // Subtle cardstock / surface crack transient
    const bufLen = Math.floor(ctx.sampleRate * 0.08);
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.22));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(920, now);
    filter.Q.setValueAtTime(1.1, now);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.09, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Autoplay or AudioContext unavailable — fail silently
  }
}

export default function ContactExperience() {
  const journeyRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const chapterRefs = useRef<(HTMLElement | null)[]>([]);
  const thudTimerRef = useRef<number | null>(null);
  const shakeTimerRef = useRef<number | null>(null);
  const dropRaf1Ref = useRef<number | null>(null);
  const dropRaf2Ref = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [activeIdx, setActiveIdx] = useState(0);
  const [visibleSet, setVisibleSet] = useState<Set<number>>(() => new Set([0]));
  const [progress, setProgress] = useState(0);
  const [landed, setLanded] = useState(false);
  const [impacting, setImpacting] = useState(false);
  const [copied, setCopied] = useState<"email" | "linkedin" | null>(null);

  const triggerDrop = (withSound = true) => {
    if (dropRaf1Ref.current !== null) window.cancelAnimationFrame(dropRaf1Ref.current);
    if (dropRaf2Ref.current !== null) window.cancelAnimationFrame(dropRaf2Ref.current);
    if (thudTimerRef.current) window.clearTimeout(thudTimerRef.current);
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    dropRaf1Ref.current = null;
    dropRaf2Ref.current = null;
    thudTimerRef.current = null;
    shakeTimerRef.current = null;

    setImpacting(false);
    setLanded(false);

    // Force reflow via next frame so animations replay cleanly
    dropRaf1Ref.current = window.requestAnimationFrame(() => {
      dropRaf1Ref.current = null;
      dropRaf2Ref.current = window.requestAnimationFrame(() => {
        dropRaf2Ref.current = null;
        setLanded(true);

        const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (prefersReduced) return;

        // Matches the 56% slam keyframe (~490ms into the 880ms drop animation)
        thudTimerRef.current = window.setTimeout(() => {
          setImpacting(true);
          if (withSound) playThudSound();
          shakeTimerRef.current = window.setTimeout(() => {
            setImpacting(false);
          }, 380);
        }, 485);
      });
    });
  };

  useEffect(() => {
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setVisibleSet(new Set(JOURNEY.map((_, i) => i)));
      setProgress(1);
      setLanded(true);
      return;
    }

    let raf = 0;
    const updateScroll = () => {
      raf = 0;
      const el = journeyRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const viewH = window.innerHeight || 800;
      const start = viewH * 0.72;
      const total = Math.max(1, rect.height - viewH * 0.35);
      const raw = (start - rect.top) / total;
      const clamped = Math.max(0, Math.min(1, raw));
      setProgress(clamped);

      // Determine active chapter closest to upper-middle reading band
      let best = 0;
      let bestDist = Infinity;
      const anchor = viewH * 0.42;
      chapterRefs.current.forEach((node, idx) => {
        if (!node) return;
        const r = node.getBoundingClientRect();
        const mid = r.top + r.height * 0.35;
        const dist = Math.abs(mid - anchor);
        if (dist < bestDist) {
          bestDist = dist;
          best = idx;
        }
      });
      setActiveIdx(best);
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(updateScroll);
    };

    updateScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    const chapterObserver = new IntersectionObserver(
      (entries) => {
        setVisibleSet((prev) => {
          let changed = false;
          const next = new Set(prev);
          for (const entry of entries) {
            if (entry.isIntersecting) {
              const idx = Number((entry.target as HTMLElement).dataset.idx);
              if (!next.has(idx)) {
                next.add(idx);
                changed = true;
              }
            }
          }
          return changed ? next : prev;
        });
      },
      { threshold: 0.22, rootMargin: "0px 0px -8% 0px" },
    );

    chapterRefs.current.forEach((node) => {
      if (node) chapterObserver.observe(node);
    });

    let dropFired = false;
    const stageObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && !dropFired) {
            dropFired = true;
            triggerDrop(true);
            stageObserver.disconnect();
          }
        }
      },
      { threshold: 0.35 },
    );

    if (stageRef.current) {
      stageObserver.observe(stageRef.current);
    }

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      if (dropRaf1Ref.current !== null) window.cancelAnimationFrame(dropRaf1Ref.current);
      if (dropRaf2Ref.current !== null) window.cancelAnimationFrame(dropRaf2Ref.current);
      if (thudTimerRef.current) window.clearTimeout(thudTimerRef.current);
      if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      chapterObserver.disconnect();
      stageObserver.disconnect();
    };
  }, []);

  const handleCardMove = (event: MouseEvent<HTMLDivElement>) => {
    const card = cardRef.current;
    if (!card || !landed) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = card.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    const tiltY = (px - 0.5) * 9;
    const tiltX = (0.5 - py) * 8;
    card.style.setProperty("--tilt-x", `${tiltX.toFixed(2)}deg`);
    card.style.setProperty("--tilt-y", `${tiltY.toFixed(2)}deg`);
    card.style.setProperty("--glare-x", `${(px * 100).toFixed(1)}%`);
    card.style.setProperty("--glare-y", `${(py * 100).toFixed(1)}%`);
  };

  const resetCardTilt = () => {
    const card = cardRef.current;
    if (!card) return;
    card.style.setProperty("--tilt-x", "0deg");
    card.style.setProperty("--tilt-y", "0deg");
    card.style.setProperty("--glare-x", "30%");
    card.style.setProperty("--glare-y", "20%");
  };

  const copyValue = async (key: "email" | "linkedin", value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      setCopied(key);
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied((current) => (current === key ? null : current));
      }, 1800);
    } catch {
      setCopied(null);
    }
  };

  return (
    <>
      <section className="cx-hero">
        <div className="cx-hero-meta">
          <span>Contact · Dossier</span>
          <span className="cx-status">
            <span className="cx-status-dot" aria-hidden="true" />
            Available for collaborations &amp; engineering roles
          </span>
        </div>
        <h1 className="cx-title">The short path to getting in touch.</h1>
        <p className="cx-subtitle">
          A quick look at how I work and what I&apos;ve been building—followed by a
          calling card and a direct line to my inbox.
        </p>
        <p className="cx-scroll-cue" aria-hidden="true">
          <span>Scroll to trace the arc</span>
          <span className="cx-scroll-cue-arrow">↓</span>
        </p>
      </section>

      <section
        className="cx-journey"
        ref={journeyRef}
        aria-label="Career and project journey"
      >
        <aside className="cx-rail-col" aria-label="Journey progress">
          <p className="cx-rail-label">
            Arc · {String(activeIdx + 1).padStart(2, "0")} / {String(JOURNEY.length).padStart(2, "0")}
          </p>
          <div
            className="cx-rail-track"
            style={{ "--progress": String(progress.toFixed(3)) } as Record<string, string>}
          >
            <div className="cx-rail-fill" aria-hidden="true" />
            {JOURNEY.map((step, idx) => (
              <div
                key={step.id}
                className="cx-rail-step"
                data-active={idx === activeIdx ? "true" : "false"}
                data-past={idx < activeIdx ? "true" : "false"}
              >
                <span className="cx-rail-num">{step.num}</span>
                <span className="cx-rail-name">{step.label}</span>
              </div>
            ))}
          </div>
        </aside>

        <div className="cx-chapters">
          {JOURNEY.map((step, idx) => (
            <article
              key={step.id}
              data-idx={idx}
              ref={(node) => {
                chapterRefs.current[idx] = node;
              }}
              className="cx-chapter"
              data-visible={visibleSet.has(idx) ? "true" : "false"}
            >
              <div className="cx-chapter-head">
                <span className="cx-chapter-kicker">
                  Chapter {step.num} · {step.label}
                </span>
                <span className="cx-chapter-year">{step.year}</span>
              </div>
              <h2>{step.title}</h2>
              <p>{step.body}</p>
              <div className="cx-chapter-tags" aria-label="Technologies and focus">
                {step.tags.map((tag) => (
                  <span key={tag} className="cx-tag">
                    {tag}
                  </span>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="cx-drop-section" aria-labelledby="calling-card-heading">
        <div className="cx-drop-header">
          <div>
            <p className="eyebrow">Direct channels</p>
            <h2 id="calling-card-heading">Take a card.</h2>
          </div>
          <button
            type="button"
            className="cx-replay-btn"
            onClick={() => triggerDrop(true)}
          >
            Replay drop <span aria-hidden="true">↺</span>
          </button>
        </div>

        <div
          ref={stageRef}
          className="cx-surface-stage"
          data-landed={landed ? "true" : "false"}
          data-impact={impacting ? "true" : "false"}
        >
          <div className="cx-surface-grid" aria-hidden="true" />
          <div className="cx-shockwave" aria-hidden="true" />

          {/* Procedural hairline surface cracks radiating from card impact */}
          <svg
            className="cx-cracks-svg"
            viewBox="0 0 1000 460"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
          >
            {/* Top-left cluster */}
            <path
              className="cx-crack-path"
              strokeWidth="1.25"
              d="M 275 112 L 238 82 L 210 92 L 170 46 L 122 30"
            />
            <path
              className="cx-crack-path cx-crack-path--fine cx-crack-path--d2"
              strokeWidth="0.9"
              d="M 238 82 L 228 40 L 204 12"
            />
            <path
              className="cx-crack-path cx-crack-path--fine cx-crack-path--d3"
              strokeWidth="0.85"
              d="M 210 92 L 160 120 L 118 112"
            />

            {/* Bottom-left cluster */}
            <path
              className="cx-crack-path"
              strokeWidth="1.35"
              d="M 282 346 L 232 372 L 198 358 L 146 410 L 82 426"
            />
            <path
              className="cx-crack-path cx-crack-path--fine cx-crack-path--d2"
              strokeWidth="0.9"
              d="M 232 372 L 216 420 L 236 452"
            />
            <path
              className="cx-crack-path cx-crack-path--fine cx-crack-path--d3"
              strokeWidth="0.8"
              d="M 272 320 L 212 312 L 174 328"
            />

            {/* Top-right cluster */}
            <path
              className="cx-crack-path"
              strokeWidth="1.25"
              d="M 728 118 L 774 88 L 818 102 L 872 48 L 934 36"
            />
            <path
              className="cx-crack-path cx-crack-path--fine cx-crack-path--d2"
              strokeWidth="0.9"
              d="M 774 88 L 792 38 L 772 8"
            />
            <path
              className="cx-crack-path cx-crack-path--fine cx-crack-path--d3"
              strokeWidth="0.8"
              d="M 818 102 L 866 132 L 920 126"
            />

            {/* Bottom-right cluster */}
            <path
              className="cx-crack-path"
              strokeWidth="1.4"
              d="M 724 344 L 778 378 L 824 362 L 880 416 L 952 438"
            />
            <path
              className="cx-crack-path cx-crack-path--fine cx-crack-path--d2"
              strokeWidth="0.9"
              d="M 778 378 L 764 426 L 788 456"
            />
            <path
              className="cx-crack-path cx-crack-path--fine cx-crack-path--d3"
              strokeWidth="0.85"
              d="M 728 292 L 796 286 L 842 308"
            />
          </svg>

          <div className="cx-card-shadow" aria-hidden="true" />

          <div className="cx-card-dropper">
            <div
              ref={cardRef}
              className="cx-card"
              onMouseMove={handleCardMove}
              onMouseLeave={resetCardTilt}
            >
              <div className="cx-card-top">
                <div className="cx-card-monogram" aria-hidden="true">
                  PR
                </div>
                <div className="cx-card-stamp">
                  HK · CS
                  <br />
                  EST. 2026
                </div>
              </div>

              <div className="cx-card-identity">
                <h3>P M Riyaan</h3>
                <p>Computer Science Student · Interactive Software Builder</p>
              </div>

              <div className="cx-card-divider" aria-hidden="true" />

              <div className="cx-card-links">
                <div className="cx-card-row">
                  <span className="cx-card-row-label">Email</span>
                  <span className="cx-card-row-value">
                    <a href={`mailto:${PLACEHOLDER_EMAIL}`} style={{ color: "inherit", textDecoration: "none" }}>
                      {PLACEHOLDER_EMAIL}
                    </a>
                    <button
                      type="button"
                      className="cx-copy-btn"
                      onClick={() => copyValue("email", PLACEHOLDER_EMAIL)}
                    >
                      {copied === "email" ? "Copied ✓" : "Copy"}
                    </button>
                  </span>
                </div>

                <a
                  className="cx-card-row"
                  href={GITHUB_URL}
                  target="_blank"
                  rel="me noreferrer"
                >
                  <span className="cx-card-row-label">GitHub</span>
                  <span className="cx-card-row-value">
                    github.com/Riyaan-UNI <span aria-hidden="true">↗</span>
                  </span>
                </a>

                <div className="cx-card-row">
                  <span className="cx-card-row-label">LinkedIn</span>
                  <span className="cx-card-row-value">
                    <span>{LINKEDIN_SLUG}</span>
                    <button
                      type="button"
                      className="cx-copy-btn"
                      onClick={() => copyValue("linkedin", LINKEDIN_SLUG)}
                    >
                      {copied === "linkedin" ? "Copied ✓" : "Copy"}
                    </button>
                  </span>
                </div>
              </div>

              <div className="cx-card-socials" aria-label="Additional social handles">
                <span className="cx-social-chip">X · @handle soon</span>
                <span className="cx-social-chip">Instagram · @handle soon</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
