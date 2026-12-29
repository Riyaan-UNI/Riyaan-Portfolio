import { useEffect, useRef, useState, type PointerEvent } from "react";

type Pointer = { x: number; y: number };

export default function DepthPhotoCard() {
  const hostRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<Pointer>({ x: 0, y: 0 });
  const [status, setStatus] = useState("Photographic study · aligned local depth map");

  function movePointer(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    targetRef.current = {
      x: (event.clientX - bounds.left) / bounds.width * 2 - 1,
      y: -((event.clientY - bounds.top) / bounds.height * 2 - 1),
    };
  }

  useEffect(() => {
    const host = hostRef.current;
    if (!host || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let active = true;
    let visible = false;
    let frame = 0;
    let renderer: import("three").WebGLRenderer | undefined;
    let resizeObserver: ResizeObserver | undefined;
    let intersectionObserver: IntersectionObserver | undefined;

    const start = async () => {
      try {
        const THREE = await import("three");
        if (!active || !host.isConnected) return;

        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setClearColor(new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue("--surface").trim()));
        host.append(renderer.domElement);
        renderer.domElement.setAttribute("aria-hidden", "true");

        const scene = new THREE.Scene();
        const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
        camera.position.z = 2;
        const loader = new THREE.TextureLoader();
        const loadTexture = (url: string) =>
          new Promise<import("three").Texture>((resolve, reject) => {
            loader.load(url, resolve, undefined, reject);
          });
        const [image, depth] = await Promise.all([
          loadTexture("/images/study-photo.jpg"),
          loadTexture("/images/study-photo-depth.svg"),
        ]);
        if (!active) {
          image.dispose();
          depth.dispose();
          return;
        }
        image.colorSpace = THREE.SRGBColorSpace;
        depth.colorSpace = THREE.NoColorSpace;

        const material = new THREE.ShaderMaterial({
          uniforms: {
            uImage: { value: image },
            uDepthMap: { value: depth },
            uPointer: { value: new THREE.Vector2() },
            uStrength: { value: 0.035 },
            uTime: { value: 0 },
          },
          vertexShader: `
            varying vec2 vUv;
            void main() {
              vUv = uv;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            uniform sampler2D uImage;
            uniform sampler2D uDepthMap;
            uniform vec2 uPointer;
            uniform float uStrength;
            uniform float uTime;
            varying vec2 vUv;
            void main() {
              float depth = texture2D(uDepthMap, vUv).r;
              vec2 offset = uPointer * (depth - 0.5) * uStrength;
              vec2 shiftedUv = clamp(vUv + offset, 0.002, 0.998);
              vec3 color = texture2D(uImage, shiftedUv).rgb;
              float grain = fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
              gl_FragColor = vec4(color + grain * 0.018, 1.0);
            }
          `,
        });
        const imageAspect = 1023 / 683;
        const geometry = new THREE.PlaneGeometry(2, 2 / imageAspect);
        const plane = new THREE.Mesh(geometry, material);
        scene.add(plane);

        const resize = () => {
          const { width, height } = host.getBoundingClientRect();
          if (!renderer || !width || !height) return;
          renderer.setSize(width, height, false);
          const aspect = width / height;
          plane.scale.set(aspect > imageAspect ? aspect / imageAspect : 1, aspect > imageAspect ? 1 : imageAspect / aspect, 1);
        };
        resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(host);
        resize();

        const current = new THREE.Vector2();
        const tick = (now: number) => {
          frame = 0;
          if (!active || !visible || document.visibilityState !== "visible") return;
          current.x += (targetRef.current.x - current.x) * 0.08;
          current.y += (targetRef.current.y - current.y) * 0.08;
          material.uniforms.uPointer.value.copy(current);
          material.uniforms.uTime.value = now * 0.001;
          renderer?.render(scene, camera);
          frame = requestAnimationFrame(tick);
        };
        const schedule = () => {
          if (visible && document.visibilityState === "visible" && !frame) {
            frame = requestAnimationFrame(tick);
          }
        };
        const onVisibilityChange = () => {
          if (document.visibilityState !== "visible") {
            cancelAnimationFrame(frame);
            frame = 0;
          } else schedule();
        };
        intersectionObserver = new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          if (visible) schedule();
          else {
            cancelAnimationFrame(frame);
            frame = 0;
          }
        });
        intersectionObserver.observe(host);
        document.addEventListener("visibilitychange", onVisibilityChange);
        setStatus("Depth parallax · pointer-driven · photo and map self-hosted");

        const cleanup = () => {
          cancelAnimationFrame(frame);
          resizeObserver?.disconnect();
          intersectionObserver?.disconnect();
          document.removeEventListener("visibilitychange", onVisibilityChange);
          geometry.dispose();
          material.dispose();
          image.dispose();
          depth.dispose();
        };
        cleanups.push(cleanup);
      } catch {
        renderer?.dispose();
        renderer?.domElement.remove();
        if (active) setStatus("WebGL is unavailable; the photograph remains visible.");
      }
    };

    const cleanups: Array<() => void> = [];
    void start();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      cleanups.forEach((cleanup) => cleanup());
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, []);

  return (
    <figure className="depth-study">
      <div className="depth-study__image" ref={hostRef} onPointerMove={movePointer}>
        <img
          className="depth-study__poster"
          src="/images/study-photo.jpg"
          alt="Black-and-white overhead photograph of a laptop, coffee cup, camera, and phone arranged on a wooden desk."
          loading="lazy"
          decoding="async"
        />
      </div>
      <figcaption className="depth-study__caption">
        <span className="mono">A tiny map of a study desk</span>
        <span>
          {status}. Photograph by{" "}
          <a href="https://www.flickr.com/photos/137643065@N06/23697457474" target="_blank" rel="noreferrer">
            pixellaphoto
          </a>{" "}
          · <a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noreferrer">CC0 1.0</a>.
        </span>
      </figcaption>
    </figure>
  );
}
