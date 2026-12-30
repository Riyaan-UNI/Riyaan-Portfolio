import { lazy, Suspense, useEffect, useState } from "react";

const INTRO_SEEN_KEY = "riyaan-contact-plane-seen";
const PaperPlaneScene = lazy(() => import("./PaperPlaneScene"));

export default function PaperPlaneIntro() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    try {
      if (window.sessionStorage.getItem(INTRO_SEEN_KEY) === "1") return;
    } catch {
      // play if storage unavailable
    }
    setOpen(true);
  }, []);

  return (
    <>
      <div className="pp-replay-bar">
        <button type="button" className="pp-replay-link" onClick={() => setOpen(true)}>
          Replay paper plane <span aria-hidden="true">↺</span>
        </button>
      </div>
      {open && (
        <Suspense fallback={null}>
          <PaperPlaneScene onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
