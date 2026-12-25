import { useEffect, useRef, useState } from "react";
import hike from "@/assets/hero-group-hike.jpg";
import "./trail.css";

export default function Trail({ compact = false }: { compact?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    const el = canvas.current;
    const track =
      el?.closest<HTMLElement>("[data-trail-track], main") ?? el?.parentElement;
    if (!el || !track) return;
    // Probe the actual canvas so Three.js can reuse the same context.
    if (!el.getContext("webgl2", { alpha: true, antialias: true })) {
      setFallback(true);
      return;
    }
    let disposed = false;
    let cleanup: (() => void) | undefined;
    const fail = () => {
      if (!disposed) setFallback(true);
    };
    el.addEventListener("webglcontextlost", fail);
    import("@/components/trailScene")
      .then(({ mountTrail }) => {
        if (!disposed) cleanup = mountTrail(el, track, compact);
      })
      .catch(fail);
    return () => {
      disposed = true;
      el.removeEventListener("webglcontextlost", fail);
      cleanup?.();
    };
  }, [compact]);
  return (
    <div className="trail-art" aria-hidden="true">
      <div className="trail-sun" />
      {fallback ? <img src={hike} alt="" /> : <canvas ref={canvas} />}
      <svg
        viewBox="0 0 600 600"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
      >
        <path
          d="M58 196C-18 110 119 46 145 98C174 156 43 132 120 75Q155 49 211 55"
          strokeDasharray="5 7"
          strokeWidth="1.8"
        />
        <g
          transform="translate(211 55) rotate(11)"
          strokeLinejoin="round"
          strokeWidth="2"
        >
          <path className="trail-plane-sail" d="M0 0L47 -14L21 20L16 6Z" />
          <path className="trail-plane-fold" d="M16 6L47 -14L19 11L14 19Z" />
        </g>
        <path
          d="M440 114q9 -4 15 4q1 -10 12 -13m3 35q7 -4 12 3q1 -8 9 -10m-56 16q5 -2 8 2q1 -6 7 -7"
          strokeWidth="3"
        />
      </svg>
    </div>
  );
}
