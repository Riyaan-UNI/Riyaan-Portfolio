import React, { useEffect, useState } from "react";

const KONAMI = [
  "ArrowUp",
  "ArrowUp",
  "ArrowDown",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowLeft",
  "ArrowRight",
  "b",
  "a",
];

interface BoxInfo {
  tag: string;
  idClass: string;
  w: number;
  h: number;
  font: string;
  size: string;
  x: number;
  y: number;
}

declare global {
  interface Window {
    riyaan?: {
      about: () => string;
      stack: () => string[];
      xray: () => string;
      overdrive: () => string;
      palette: () => string;
    };
  }
}

export default function DevToolsKit() {
  const [xray, setXray] = useState(false);
  const [overdrive, setOverdrive] = useState(false);
  const [hoverBox, setHoverBox] = useState<BoxInfo | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2200);
  };

  // Apply data attributes on <html> so CSS handles overlays cleanly
  useEffect(() => {
    document.documentElement.dataset.xray = xray ? "true" : "false";
    if (!xray) setHoverBox(null);
  }, [xray]);

  useEffect(() => {
    document.documentElement.dataset.overdrive = overdrive ? "true" : "false";
  }, [overdrive]);

  // Listen for CommandPalette / Shift+X / Konami / Console API triggers
  useEffect(() => {
    const toggleXray = () => {
      setXray((prev) => {
        const next = !prev;
        flash(next ? "X-RAY: ON (Shift+X to exit)" : "X-RAY: OFF");
        return next;
      });
    };

    const toggleOverdrive = () => {
      setOverdrive((prev) => {
        const next = !prev;
        flash(next ? "OVERDRIVE: CRT ENGAGED" : "OVERDRIVE: RESTORED");
        return next;
      });
    };

    const onXrayEvent = () => toggleXray();
    const onOverdriveEvent = () => toggleOverdrive();

    let seqIdx = 0;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable;

      if (!inInput && e.shiftKey && e.key.toLowerCase() === "x") {
        e.preventDefault();
        toggleXray();
        return;
      }

      if (e.key === "Escape" && (xray || overdrive)) {
        if (overdrive) setOverdrive(false);
      }

      // Konami sequence tracker
      const expected = KONAMI[seqIdx];
      if (e.key.toLowerCase() === expected.toLowerCase()) {
        seqIdx++;
        if (seqIdx === KONAMI.length) {
          seqIdx = 0;
          toggleOverdrive();
        }
      } else {
        seqIdx = e.key.toLowerCase() === KONAMI[0].toLowerCase() ? 1 : 0;
      }
    };

    window.addEventListener("dev:xray", onXrayEvent);
    window.addEventListener("dev:overdrive", onOverdriveEvent);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("dev:xray", onXrayEvent);
      window.removeEventListener("dev:overdrive", onOverdriveEvent);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [xray, overdrive]);

  // Live DOM bounding-box inspector when X-Ray is enabled
  useEffect(() => {
    if (!xray) return;
    const onMove = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      if (!el || el.closest(".dev-hud") || el.closest(".cmd-backdrop")) {
        setHoverBox(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      const cs = window.getComputedStyle(el);
      const cls =
        typeof el.className === "string" && el.className.trim()
          ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}`
          : "";
      setHoverBox({
        tag: el.tagName.toLowerCase(),
        idClass: `${el.id ? `#${el.id}` : ""}${cls}`,
        w: Math.round(rect.width),
        h: Math.round(rect.height),
        font: cs.fontFamily.split(",")[0].replace(/['"]/g, ""),
        size: cs.fontSize,
        x: Math.min(e.clientX + 14, window.innerWidth - 250),
        y: Math.min(e.clientY + 14, window.innerHeight - 90),
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, [xray]);

  // Styled DevTools Console greeting + live window.riyaan API
  useEffect(() => {
    const api = {
      about: () =>
        "P M Riyaan — CS student in Hong Kong building full-stack apps, WebGL physics, and clear interfaces.",
      stack: () => ["Astro", "React 19", "TypeScript", "Three.js", "Rapier3D", "MediaPipe", "Express", "SQLite"],
      xray: () => {
        window.dispatchEvent(new CustomEvent("dev:xray"));
        return "Toggled DOM X-Ray inspector.";
      },
      overdrive: () => {
        window.dispatchEvent(new CustomEvent("dev:overdrive"));
        return "Toggled CRT overdrive mode.";
      },
      palette: () => {
        window.dispatchEvent(new CustomEvent("cmd:open"));
        return "Opened Command Palette.";
      },
    };
    window.riyaan = api;

    console.log(
      "%c PR %c P M Riyaan · You popped open DevTools.",
      "background:#828fff;color:#08090a;font-weight:700;padding:3px 6px;border-radius:4px;",
      "color:#828fff;font-family:monospace;font-size:12px;",
    );
    console.log(
      "%cTry: riyaan.xray()  |  riyaan.overdrive()  |  riyaan.palette()  |  Shift+X  |  ↑↑↓↓←→←→BA",
      "color:#8a8f98;font-family:monospace;font-size:11px;",
    );
  }, []);

  return (
    <>
      {overdrive && <div className="dev-crt-overlay" aria-hidden="true" />}

      {hoverBox && xray && (
        <div
          className="dev-hud dev-inspector"
          style={{ left: `${hoverBox.x}px`, top: `${hoverBox.y}px` }}
          aria-hidden="true"
        >
          <div className="dev-inspector__node">
            <strong>{hoverBox.tag}</strong>
            <span>{hoverBox.idClass}</span>
          </div>
          <div className="dev-inspector__meta">
            <span>
              {hoverBox.w} × {hoverBox.h}px
            </span>
            <span>
              {hoverBox.font} · {hoverBox.size}
            </span>
          </div>
        </div>
      )}

      {(xray || overdrive || toast) && (
        <div className="dev-hud dev-status-bar" role="status" aria-live="polite">
          {toast && <span className="dev-pill">{toast}</span>}
          {xray && (
            <button
              type="button"
              className="dev-pill dev-pill--active"
              onClick={() => setXray(false)}
            >
              X-RAY ON ×
            </button>
          )}
          {overdrive && (
            <button
              type="button"
              className="dev-pill dev-pill--crt"
              onClick={() => setOverdrive(false)}
            >
              CRT OVERDRIVE ×
            </button>
          )}
        </div>
      )}
    </>
  );
}
