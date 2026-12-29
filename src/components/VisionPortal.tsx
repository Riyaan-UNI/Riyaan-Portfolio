import { useEffect, useRef, useState, type PointerEvent } from "react";

type HandFrame = { x: number; y: number; pinch: boolean };
type VisionState = "idle" | "starting" | "running" | "error";
type VisionLandmarker = {
  detectForVideo: (
    video: HTMLVideoElement,
    timestamp: number,
  ) => { landmarks?: Array<Array<{ x: number; y: number }>> };
  close: () => void;
};

export default function VisionPortal() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scratchRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<VisionLandmarker | null>(null);
  const handRef = useRef<HandFrame | null>(null);
  const pointerRef = useRef<HandFrame>({ x: 0.5, y: 0.5, pinch: false });
  const mountedRef = useRef(true);
  const cameraActiveRef = useRef(false);
  const startVisionRef = useRef<() => void>(() => {});
  const stopVisionRef = useRef<() => void>(() => {});
  const [state, setState] = useState<VisionState>("idle");
  const [error, setError] = useState("");

  function stopCamera() {
    stopVisionRef.current();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    landmarkerRef.current?.close();
    landmarkerRef.current = null;
    handRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setState("idle");
  }

  useEffect(() => {
    let active = true;
    mountedRef.current = true;
    cameraActiveRef.current = false;
    let renderFrame = 0;
    let visionFrame = 0;
    let lastInference = 0;
    let lastRender = 0;

    const video = videoRef.current;
    const output = canvasRef.current;
    const scratch = scratchRef.current;
    const context = output?.getContext("2d");
    const scratchContext = scratch?.getContext("2d", { willReadFrequently: true });
    if (!video || !output || !scratch || !context || !scratchContext) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const render = (now: number) => {
      if (!reducedMotion) renderFrame = requestAnimationFrame(render);
      if (now - lastRender < 50) return;
      lastRender = now;
      const columns = 72;
      const rows = 30;
      if (output.width !== columns * 8 || output.height !== rows * 12) {
        output.width = columns * 8;
        output.height = rows * 12;
        scratch.width = columns;
        scratch.height = rows;
      }

      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        scratchContext.save();
        scratchContext.translate(columns, 0);
        scratchContext.scale(-1, 1);
        scratchContext.drawImage(video, 0, 0, columns, rows);
        scratchContext.restore();
      } else {
        const image = scratchContext.createImageData(columns, rows);
        for (let y = 0; y < rows; y += 1) {
          for (let x = 0; x < columns; x += 1) {
            const value = Math.max(0, Math.min(1, (Math.sin(x * 0.23 + now / 1200) + Math.cos(y * 0.3) + 2) / 4));
            const offset = (y * columns + x) * 4;
            image.data[offset] = value * 255;
            image.data[offset + 1] = value * 255;
            image.data[offset + 2] = value * 255;
            image.data[offset + 3] = 255;
          }
        }
        scratchContext.putImageData(image, 0, 0);
      }

      const pixels = scratchContext.getImageData(0, 0, columns, rows).data;
      const point = handRef.current ?? pointerRef.current;
      const characters = " .,:;irsXA253hMHGS#9B&@";
      const palette = getComputedStyle(document.documentElement);
      const background = palette.getPropertyValue("--lab-background").trim();
      const highlight = palette.getPropertyValue("--lab-highlight").trim();
      const foreground = palette.getPropertyValue("--lab-foreground").trim();
      context.fillStyle = background;
      context.fillRect(0, 0, output.width, output.height);
      context.font = "10px monospace";
      context.textBaseline = "top";
      for (let y = 0; y < rows; y += 1) {
        for (let x = 0; x < columns; x += 1) {
          const offset = (y * columns + x) * 4;
          const brightness =
            (pixels[offset] * 0.2126 + pixels[offset + 1] * 0.7152 + pixels[offset + 2] * 0.0722) / 255;
          const dx = x / columns - point.x;
          const dy = y / rows - point.y;
          const distance = Math.hypot(dx, dy);
          const swirl = Math.sin(Math.atan2(dy, dx) * 3 + distance * 27 - now / 250);
          const portal = distance < (point.pinch ? 0.2 : 0.13) ? 0.25 + (swirl + 1) * 0.25 : 0;
          const level = Math.min(1, brightness + portal);
          const glyph = characters[Math.round(level * (characters.length - 1))];
          context.fillStyle = level > 0.55 ? highlight : foreground;
          context.fillText(glyph, x * 8, y * 12);
        }
      }
    };

    const requestNextVisionFrame = (callback: (now: number) => void) => {
      if ("requestVideoFrameCallback" in video) {
        visionFrame = video.requestVideoFrameCallback(callback);
      } else {
        visionFrame = requestAnimationFrame(callback);
      }
    };
    const cancelVisionFrame = () => {
      if ("cancelVideoFrameCallback" in video && visionFrame) {
        video.cancelVideoFrameCallback(visionFrame);
      }
      if (visionFrame) cancelAnimationFrame(visionFrame);
      visionFrame = 0;
    };
    const runVisionLoop = (now: number) => {
      if (!active || !cameraActiveRef.current) return;
      if (now - lastInference >= 33 && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        lastInference = now;
        const result = landmarkerRef.current?.detectForVideo(video, now);
        const hand = result?.landmarks?.[0];
        if (hand) {
          const thumb = hand[4];
          const index = hand[8];
          handRef.current = {
            x: 1 - index.x,
            y: index.y,
            pinch: Math.hypot(thumb.x - index.x, thumb.y - index.y) < 0.055,
          };
        } else {
          handRef.current = null;
        }
      }
      requestNextVisionFrame(runVisionLoop);
    };

    startVisionRef.current = () => {
      if (!active || cameraActiveRef.current) return;
      cameraActiveRef.current = true;
      requestNextVisionFrame(runVisionLoop);
    };
    stopVisionRef.current = () => {
      cameraActiveRef.current = false;
      cancelVisionFrame();
    };
    if (reducedMotion) render(performance.now());
    else renderFrame = requestAnimationFrame(render);
    return () => {
      active = false;
      mountedRef.current = false;
      cancelAnimationFrame(renderFrame);
      stopVisionRef.current();
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  async function enableCamera() {
    if (!mountedRef.current) return;
    setState("starting");
    setError("");
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("This browser does not support camera access. The pointer portal still works.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error("The camera preview is not available.");
      video.srcObject = stream;
      await video.play();

      const vision = await import("@mediapipe/tasks-vision");
      const files = await vision.FilesetResolver.forVisionTasks("/mediapipe/wasm");
      const landmarker = await vision.HandLandmarker.createFromOptions(files, {
        baseOptions: {
          modelAssetPath: "/models/hand_landmarker.task",
          delegate: "CPU",
        },
        runningMode: "VIDEO",
        numHands: 2,
      });
      if (!mountedRef.current) {
        landmarker.close();
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      landmarkerRef.current = landmarker;
      startVisionRef.current();
      setState("running");
    } catch (cause) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      if (mountedRef.current) {
        setState("error");
        setError(cause instanceof Error ? cause.message : "Camera vision could not start.");
      }
    }
  }

  function updatePointer(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    pointerRef.current = {
      ...pointerRef.current,
      x: (event.clientX - bounds.left) / bounds.width,
      y: (event.clientY - bounds.top) / bounds.height,
    };
  }

  return (
    <section className="vision-panel" aria-label="Opt-in computer vision experiment">
      <div className="vision-panel__header">
        <p className="mono">ASCII whirlpool · local vision</p>
        <p>Move a pointer over the portal; camera mode is optional.</p>
      </div>
      <div className="vision-portal" onPointerMove={updatePointer}>
        <video ref={videoRef} className="vision-video" muted playsInline aria-label="Local camera preview" />
        <canvas ref={canvasRef} className="vision-canvas" aria-label="ASCII luminance portal controlled by a pointer or hand" />
        <canvas ref={scratchRef} className="vision-scratch" aria-hidden="true" />
      </div>
      <div className="vision-panel__actions">
        {state === "running" ? (
          <button type="button" className="button-link button-link--quiet" onClick={stopCamera}>
            Turn camera off
          </button>
        ) : (
          <button
            type="button"
            className="button-link button-link--quiet"
            onClick={enableCamera}
            disabled={state === "starting"}
          >
            {state === "starting" ? "Opening the local lens…" : "Enable camera gesture mode"}
          </button>
        )}
        <p className="vision-privacy">
          Camera starts only after you press the button. Inference runs locally in this browser;
          frames are not uploaded.
        </p>
      </div>
      {error && <p className="form-message" role="alert">{error}</p>}
      <p className="lab-stage__caption">Pinch to tighten the portal. Mouse and touch use the same portal coordinates.</p>
    </section>
  );
}
