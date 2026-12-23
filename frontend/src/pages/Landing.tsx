import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Compass,
  Menu,
  Plus,
  X,
} from "lucide-react";
import "@fontsource-variable/newsreader/opsz-italic.css";
import hike from "@/assets/hero-group-hike.jpg";
import "./landing.css";

const steps = [
  [
    "Find your people.",
    "Browse open fellowships. Look for a destination, pace and budget that feel right, then introduce yourself.",
    "Explore fellowships",
    "/fellowships",
  ],
  [
    "Plan together.",
    "Once you’re in, meet the group in a private chat. Vote on dates and build a route everyone can enjoy.",
    "Start a fellowship",
    "/fellowships/new",
  ],
  [
    "Hit the trail.",
    "Keep the plan close while you travel. When you’re back, invite your favourite companions on the next adventure.",
    "Find your next trip",
    "/fellowships",
  ],
];

function Trail() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    const el = canvas.current;
    const track = el?.closest("main");
    if (!el || !track) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;
    const fail = () => {
      if (!disposed) setFallback(true);
    };
    el.addEventListener("webglcontextlost", fail);
    import("@/components/trailScene")
      .then(({ mountTrail }) => {
        if (!disposed) cleanup = mountTrail(el, track);
      })
      .catch(fail);
    return () => {
      disposed = true;
      el.removeEventListener("webglcontextlost", fail);
      cleanup?.();
    };
  }, []);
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
          <path fill="#fffdf4" d="M0 0L47 -14L21 20L16 6Z" />
          <path fill="#ffc4a5" d="M16 6L47 -14L19 11L14 19Z" />
        </g>
        <path
          d="M440 114q9 -4 15 4q1 -10 12 -13m3 35q7 -4 12 3q1 -8 9 -10m-56 16q5 -2 8 2q1 -6 7 -7"
          strokeWidth="3"
        />
      </svg>
    </div>
  );
}

export default function Landing() {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // The route is lazy-loaded, so the browser may look for this anchor before mount.
    if (window.location.hash === "#how-it-works") {
      document.getElementById("how-it-works")?.scrollIntoView();
    }
  }, []);
  return (
    <div className="trail-home">
      <header
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setOpen(false);
            toggle.current?.focus();
          }
        }}
      >
        <a href="#intro" aria-label="waytowalk home">
          <img src="/brand/waytowalk-logo-name.svg" alt="waytowalk" />
        </a>
        <button
          ref={toggle}
          aria-label="Menu"
          aria-expanded={open}
          aria-controls="trail-nav"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav
          id="trail-nav"
          aria-label="Main"
          data-open={open}
          onClick={() => setOpen(false)}
        >
          <Link to="/fellowships">Discover</Link>
          <a href="#how-it-works">How it works</a>
          <Link to="/guidelines">Community guidelines</Link>
        </nav>
        <Link className="trail-login" to="/auth">
          Sign in <ArrowUpRight size={17} />
        </Link>
      </header>
      <main id="main-content">
        <aside aria-hidden="true">
          <Trail />
        </aside>
        <section id="intro">
          <div className="trail-label">
            <Compass size={18} /> Travel fellowships
          </div>
          <h1>
            Find your
            <br />
            <em>travel crew.</em>
          </h1>
          <p>
            Meet people heading your way. Start a fellowship, plan together and
            turn strangers into travel companions.
          </p>
          <div className="trail-actions">
            <Link to="/fellowships">
              Discover fellowships <ArrowRight size={19} />
            </Link>
            <Link to="/fellowships/new">
              <Plus size={18} /> Start a fellowship
            </Link>
          </div>
          <a className="trail-scroll" href="#how-it-works">
            <ArrowDown size={17} /> Scroll to explore
          </a>
        </section>
        {steps.map(([title, copy, action, path], i) => (
          <section id={i === 0 ? "how-it-works" : undefined} key={title}>
            <div className="trail-label">
              How it works &nbsp; / &nbsp; 0{i + 1}
            </div>
            <h2>{title}</h2>
            <p>{copy}</p>
            <Link className="trail-next" to={path}>
              {action} <ArrowRight size={18} />
            </Link>
          </section>
        ))}
      </main>
      <footer>
        <strong>waytowalk</strong>
        <Link to="/guidelines">Guidelines</Link>
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
        <Link to="/agencies">For partners</Link>
      </footer>
    </div>
  );
}
