import { useEffect, useRef, useState } from "react";

const glyphs = ["4", "0", "4"];

export default function Gravity404() {
  const stageRef = useRef<HTMLDivElement>(null);
  const piecesRef = useRef<Array<HTMLSpanElement | null>>([]);
  const [status, setStatus] = useState("Give a number a tap if it looks lonely.");

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let active = true;
    let frame = 0;
    let engine: import("matter-js").Engine | undefined;
    let bodies: import("matter-js").Body[] = [];
    let clearWorld = () => {};
    let clearInteractions = () => {};

    const start = async () => {
      try {
        const Matter = await import("matter-js");
        if (!active || !stage.isConnected) return;

        const bounds = stage.getBoundingClientRect();
        engine = Matter.Engine.create({ gravity: { x: 0, y: 1, scale: 0.001 } });
        const width = Math.max(bounds.width, 320);
        const height = Math.max(bounds.height, 260);
        const pieceWidth = Math.min(120, width * 0.25);
        const pieceHeight = Math.min(160, width * 0.33);
        const floor = Matter.Bodies.rectangle(width / 2, height + 40, width + 200, 80, {
          isStatic: true,
        });
        const leftWall = Matter.Bodies.rectangle(-40, height / 2, 80, height * 2, {
          isStatic: true,
        });
        const rightWall = Matter.Bodies.rectangle(width + 40, height / 2, 80, height * 2, {
          isStatic: true,
        });
        bodies = glyphs.map((_, index) =>
          Matter.Bodies.rectangle(
            width / 2 + (index - 1) * (pieceWidth + 18),
            20 - index * 75,
            pieceWidth,
            pieceHeight,
            { restitution: 0.78, friction: 0.08, frictionAir: 0.004 },
          ),
        );
        Matter.Composite.add(engine.world, [floor, leftWall, rightWall, ...bodies]);
        const pop = (event: PointerEvent) => {
          const target = event.currentTarget as HTMLElement;
          const index = Number(target.dataset.index);
          const body = bodies[index];
          Matter.Body.applyForce(body, body.position, {
            x: (Math.random() - 0.5) * 0.02,
            y: -0.035,
          });
        };
        const handlers = piecesRef.current.flatMap((element) => {
          if (!element) return [];
          element.addEventListener("pointerdown", pop);
          return [[element, pop] as const];
        });
        clearInteractions = () => {
          handlers.forEach(([element, handler]) =>
            element.removeEventListener("pointerdown", handler),
          );
        };
        clearWorld = () => Matter.Engine.clear(engine!);

        let last = performance.now();
        let accumulator = 0;
        const tick = (now: number) => {
          frame = requestAnimationFrame(tick);
          accumulator += Math.min((now - last) / 1000, 0.05);
          last = now;
          while (accumulator >= 1 / 60) {
            Matter.Engine.update(engine!, 1000 / 60);
            accumulator -= 1 / 60;
          }
          bodies.forEach((body, index) => {
            const element = piecesRef.current[index];
            if (!element) return;
            element.style.transform =
              `translate3d(${body.position.x - pieceWidth / 2}px, ${body.position.y - pieceHeight / 2}px, 0) rotate(${body.angle}rad)`;
          });
        };
        frame = requestAnimationFrame(tick);
        setStatus("The numbers have been released. Tap one to add a little chaos.");
      } catch {
        if (active) setStatus("The physics is resting; the links still work perfectly.");
      }
    };

    void start();
    return () => {
      active = false;
      cancelAnimationFrame(frame);
      clearInteractions();
      clearWorld();
      piecesRef.current.forEach((element) => {
        if (element) element.style.transform = "";
      });
      bodies = [];
    };
  }, []);

  return (
    <div className="gravity-stage" ref={stageRef} aria-label="Interactive falling 404 numerals">
      {glyphs.map((glyph, index) => (
        <span
          className="gravity-glyph"
          data-index={index}
          key={`${glyph}-${index}`}
          ref={(element) => { piecesRef.current[index] = element; }}
          aria-hidden="true"
        >
          {glyph}
        </span>
      ))}
      <p className="gravity-hint" role="status">{status}</p>
    </div>
  );
}
