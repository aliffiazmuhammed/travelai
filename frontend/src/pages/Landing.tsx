import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { journeysUntil, watchJourneys } from "@/lib/journeyLink";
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
import Trail from "@/components/Trail";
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

export default function Landing() {
  const showJourneys = useSyncExternalStore(watchJourneys, () => journeysUntil() > Date.now());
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
          <Link to="/fellowships">Travel partners</Link>
          <a href="#how-it-works">How it works</a>
          <Link to="/guidelines">Community guidelines</Link>
        </nav>
        <Link className="trail-login" to={showJourneys ? "/dashboard" : "/auth"}>
          {showJourneys ? "My journeys" : "Sign in"} <ArrowUpRight size={17} />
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
              Find travel partners <ArrowRight size={19} />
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
        <Link to="/fellowships">Travel partners</Link>
      </footer>
    </div>
  );
}
