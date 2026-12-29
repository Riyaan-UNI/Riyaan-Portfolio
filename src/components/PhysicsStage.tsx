import { useEffect, useRef, useState } from "react";

type StageStatus = "loading" | "ready" | "unsupported" | "reduced" | "error";

export default function PhysicsStage() {
  const hostRef = useRef<HTMLDivElement>(null);
  const nudgeRef = useRef<() => void>(() => {});
  const [status, setStatus] = useState<StageStatus>("loading");

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStatus("reduced");
      return;
    }

    let active = true;
    let frame = 0;
    let observer: IntersectionObserver | undefined;
    let resizeObserver: ResizeObserver | undefined;
    let renderer: import("three").WebGLRenderer | undefined;
    let engine: import("@dimforge/rapier3d-compat").World | undefined;
    let cleanup: (() => void) | undefined;
    let visible = true;
    let previous = 0;
    let accumulator = 0;

    const setup = async () => {
      try {
        const [THREE, RAPIER] = await Promise.all([
          import("three"),
          import("@dimforge/rapier3d-compat"),
        ]);
        await RAPIER.init();
        if (!active || !host.isConnected) return;

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
        camera.position.set(0, 4.8, 10.5);
        camera.lookAt(0, 1, 0);

        try {
          renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        } catch {
          setStatus("unsupported");
          return;
        }
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setClearColor(0x000000, 0);
        host.replaceChildren(renderer.domElement);
        renderer.domElement.setAttribute("aria-label", "Interactive physics stack of programming-language blocks");

        const style = getComputedStyle(document.documentElement);
        const tone = (name: string) =>
          new THREE.Color(style.getPropertyValue(name).trim());
        scene.add(new THREE.HemisphereLight(tone("--surface-raised"), tone("--moss"), 2.2));
        const keyLight = new THREE.DirectionalLight(0xffffff, 3.5);
        keyLight.position.set(-4, 8, 7);
        scene.add(keyLight);

        const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
        engine = world;
        const ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.5, 0));
        world.createCollider(RAPIER.ColliderDesc.cuboid(5.5, 0.5, 2), ground);

        const labels = ["React", "TypeScript", "CSS", "Python", "Curiosity"];
        const colors = [
          tone("--moss"),
          tone("--accent"),
          tone("--ember"),
          tone("--ink-soft"),
          tone("--lemon"),
        ];
        const blocks = labels.map((label, index) => {
          const x = (index % 2 === 0 ? -1 : 1) * (index < 3 ? 0.8 : 1.6);
          const y = 0.55 + Math.floor(index / 2) * 1.02;
          const body = world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic()
              .setTranslation(x, y, 0)
              .setCanSleep(false),
          );
          world.createCollider(
            RAPIER.ColliderDesc.cuboid(index === 4 ? 1.2 : 1.15, 0.42, 0.34)
              .setRestitution(0.38)
              .setFriction(0.75),
            body,
          );
          const labelCanvas = document.createElement("canvas");
          labelCanvas.width = 480;
          labelCanvas.height = 144;
          const labelContext = labelCanvas.getContext("2d");
          if (!labelContext) throw new Error("The project labels could not be drawn.");
          labelContext.fillStyle = style.getPropertyValue("--lab-highlight").trim();
          labelContext.font = "600 48px Geist, sans-serif";
          labelContext.textAlign = "center";
          labelContext.textBaseline = "middle";
          labelContext.fillText(label, labelCanvas.width / 2, labelCanvas.height / 2);
          const texture = new THREE.CanvasTexture(labelCanvas);
          texture.colorSpace = THREE.SRGBColorSpace;
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(index === 4 ? 2.4 : 2.3, 0.84, 0.68),
            new THREE.MeshStandardMaterial({
              color: colors[index],
              map: texture,
              roughness: 0.64,
            }),
          );
          scene.add(mesh);
          return { body, mesh, texture };
        });

        const resize = () => {
          const { width, height } = host.getBoundingClientRect();
          if (!width || !height || !renderer) return;
          renderer.setSize(width, height, false);
          camera.aspect = width / height;
          camera.updateProjectionMatrix();
        };
        resizeObserver = new ResizeObserver(resize);
        resizeObserver.observe(host);
        resize();

        const pop = (event: PointerEvent) => {
          const bounds = host.getBoundingClientRect();
          const localX = (event.clientX - bounds.left) / bounds.width;
          const chosen = blocks.reduce((nearest, current) => {
            const distance = Math.abs((current.body.translation().x + 2.8) / 5.6 - localX);
            return distance < nearest.distance ? { block: current, distance } : nearest;
          }, { block: blocks[0], distance: Infinity }).block;
          chosen.body.applyImpulse({ x: (localX - 0.5) * 4, y: 3.8, z: 0 }, true);
        };
        nudgeRef.current = () => {
          blocks[2].body.applyImpulse({ x: 0.8, y: 4.4, z: 0 }, true);
        };
        const onVisibility = () => {
          visible = document.visibilityState === "visible";
        };
        document.addEventListener("visibilitychange", onVisibility);

        observer = new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting && document.visibilityState === "visible";
        });
        observer.observe(host);

        const tick = (now: number) => {
          frame = requestAnimationFrame(tick);
          if (!visible || !renderer) return;
          if (previous === 0) previous = now;
          accumulator += Math.min((now - previous) / 1000, 0.05);
          previous = now;
          const fixedStep = 1 / 60;
          while (accumulator >= fixedStep) {
            world.timestep = fixedStep;
            world.step();
            accumulator -= fixedStep;
          }
          for (const { body, mesh } of blocks) {
            const position = body.translation();
            const rotation = body.rotation();
            mesh.position.set(position.x, position.y, position.z);
            mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
          }
          renderer.render(scene, camera);
        };

        host.addEventListener("pointerdown", pop);
        frame = requestAnimationFrame(tick);
        cleanup = () => {
          cancelAnimationFrame(frame);
          resizeObserver?.disconnect();
          observer?.disconnect();
          document.removeEventListener("visibilitychange", onVisibility);
          host.removeEventListener("pointerdown", pop);
          for (const { mesh, texture } of blocks) {
            mesh.geometry.dispose();
            texture.dispose();
            const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            materials.forEach((material) => material.dispose());
          }
          renderer?.dispose();
          world.free();
        };
        setStatus("ready");
      } catch {
        renderer?.dispose();
        engine?.free();
        if (active) setStatus("error");
      }
    };

    setStatus("loading");
    void setup();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      if (cleanup) cleanup();
      else {
        renderer?.dispose();
        engine?.free();
      }
      resizeObserver?.disconnect();
      observer?.disconnect();
    };
  }, []);

  const message = {
    loading: "Waking the blocks. Gravity has been informed.",
    ready: "Tap the stack to give it a little nudge.",
    unsupported: "This browser has no WebGL. The project list above is still fully operational.",
    reduced: "Motion is reduced on this device. The stack is listed here instead.",
    error: "The physics stage could not start. The rest of the lab remains available.",
  }[status];

  return (
    <section className="lab-stage" aria-label="Physics playground">
      <div className="lab-stage__header">
        <p className="mono">Rapier stack · fixed-step physics</p>
        <p className="lab-stage__status" role="status">{message}</p>
      </div>
      <div className="physics-host" ref={hostRef} data-state={status} />
      <button
        className="button-link button-link--quiet"
        type="button"
        onClick={() => nudgeRef.current()}
        disabled={status !== "ready"}
      >
        Nudge the stack
      </button>
      <ul className="visually-hidden" aria-label="Blocks in the physics stack">
        <li>React</li><li>TypeScript</li><li>CSS</li><li>Python</li><li>Curiosity</li>
      </ul>
      <p className="lab-stage__caption">Fixed 1/60 s stepping · capped pixel ratio · pauses off-screen.</p>
    </section>
  );
}
