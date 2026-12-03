import { useEffect, useRef } from "react";

/**
 * Slowly turning rings of small monospace glyphs, drawn on a canvas.
 * Inspired by the radial "sun" graphic of the Optimus template; it reads a
 * little like a coil of wire rope seen end-on.
 */
const GLYPHS = ["┤", "┬", "└", "┐", "⊥", "╷", "▮", "·", "┘", "┌"];

export function GlyphOrbit({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let size = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      size = Math.min(rect.width, rect.height);
      canvas.width = rect.width * dpr;
      canvas.height = rect.height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    // Fixed pseudo-random glyph per slot so the pattern doesn't flicker.
    const pick = (ring: number, slot: number) => GLYPHS[(ring * 7 + slot * 13 + ((slot * ring) % 5)) % GLYPHS.length]!;

    const draw = (t: number) => {
      const rect = canvas.getBoundingClientRect();
      ctx.clearRect(0, 0, rect.width, rect.height);
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const maxR = size * 0.48;
      const rings = 11;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let r = 0; r < rings; r++) {
        const radius = maxR * (0.16 + (0.84 * r) / (rings - 1));
        const count = Math.max(18, Math.floor((2 * Math.PI * radius) / (r < 3 ? 9 : 15)));
        const dir = r % 2 === 0 ? 1 : -1;
        const speed = (0.00004 + 0.00002 * (rings - r)) * dir;
        const fontSize = 8 + r * 0.9;
        ctx.font = `${fontSize}px "JetBrains Mono Variable", ui-monospace, monospace`;
        // A soft wave of darkness travels outward through the rings.
        const wave = 0.5 + 0.5 * Math.sin(t * 0.0012 - r * 0.7);

        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2 + t * speed;
          const gap = Math.sin(i * 1.7 + r * 3.1) > 0.82; // leave a few holes, like the template
          if (gap) continue;
          const x = cx + Math.cos(angle) * radius;
          const y = cy + Math.sin(angle) * radius;
          const alpha = 0.1 + 0.28 * wave * (1 - r / rings) + 0.08 * Math.sin(i * 0.9 + t * 0.002);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(angle + Math.PI / 2);
          ctx.fillStyle = `rgba(8, 5, 3, ${Math.max(0.05, Math.min(0.55, alpha))})`;
          ctx.fillText(pick(r, i), 0, 0);
          ctx.restore();
        }
      }

      // Centre mark.
      ctx.fillStyle = "rgba(8, 5, 3, 0.7)";
      ctx.font = `12px "JetBrains Mono Variable", ui-monospace, monospace`;
      ctx.fillText("└", cx, cy);
    };

    const loop = (t: number) => {
      draw(t);
      frame = requestAnimationFrame(loop);
    };

    resize();
    const observer = new ResizeObserver(() => {
      resize();
      if (reduceMotion) draw(0);
    });
    observer.observe(canvas);
    if (reduceMotion) draw(0);
    else frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className={className} />;
}
