// src/scripts/tabChoreography.ts
export function initTabChoreography(originalTitle = document.title): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const link =
    document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]') ??
    document.querySelector<HTMLLinkElement>('link[rel="icon"]');

  const originalHref = link?.href;
  const canvas = document.createElement("canvas");
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext("2d");

  let awayTimer: number | null = null;
  let scrollRaf: number | null = null;
  let lastProgress = 0.08;

  const isProfessionalMode = () =>
    document.documentElement.dataset.mode === "professional";

  const drawProgressFavicon = (progress: number, isAway = false) => {
    if (!ctx || !link || reducedMotion) return;
    const clamped = Math.max(0.08, Math.min(1, progress));
    ctx.clearRect(0, 0, 32, 32);

    // Solid rounded tile legible on both light & dark browser tabs (incl. Safari)
    ctx.fillStyle = isAway ? "#23252A" : "#08090A";
    ctx.beginPath();
    ctx.roundRect(0, 0, 32, 32, 7);
    ctx.fill();

    // Subtle scroll progress arc (0 -> 1)
    ctx.strokeStyle = isAway ? "#8A8F98" : "#828FFF";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(16, 16, 11.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamped);
    ctx.stroke();

    // Crisp PR monogram anchor
    ctx.fillStyle = isAway ? "#8A8F98" : "#F7F8F8";
    ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("PR", 16, 16.5);

    link.href = canvas.toDataURL("image/png");
  };

  const onScroll = () => {
    if (document.visibilityState !== "visible" || scrollRaf !== null) return;
    scrollRaf = window.requestAnimationFrame(() => {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      lastProgress = Math.max(0.08, Math.min(1, window.scrollY / max));
      drawProgressFavicon(lastProgress, false);
      scrollRaf = null;
    });
  };

  const onVisibility = () => {
    if (awayTimer !== null) {
      window.clearTimeout(awayTimer);
      awayTimer = null;
    }
    if (document.visibilityState === "hidden") {
      awayTimer = window.setTimeout(() => {
        document.title = isProfessionalMode()
          ? "◦ Paused — P M Riyaan"
          : "◦ Come back, my CSS misses you — P M Riyaan";
        drawProgressFavicon(lastProgress, true);
      }, 800);
    } else {
      document.title = originalTitle;
      if (reducedMotion && originalHref && link) {
        link.href = originalHref;
      } else {
        drawProgressFavicon(lastProgress, false);
      }
    }
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);
  onScroll();

  return () => {
    if (awayTimer !== null) window.clearTimeout(awayTimer);
    if (scrollRaf !== null) window.cancelAnimationFrame(scrollRaf);
    window.removeEventListener("scroll", onScroll);
    document.removeEventListener("visibilitychange", onVisibility);
    document.title = originalTitle;
    if (originalHref && link) link.href = originalHref;
  };
}
