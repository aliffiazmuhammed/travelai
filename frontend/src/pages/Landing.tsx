import { SkipLink } from "@/components/a11y/SkipLink";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { journeysUntil, watchJourneys } from "@/lib/journeyLink";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Backpack,
  Camera,
  Car,
  Compass,
  Mountain,
  Trees,
  Waves,
  Menu,
  Plus,
  X,
} from "lucide-react";
import camp from "@/assets/landing-group-camp.jpg";
import Trail from "@/components/Trail";
import { SUPPORT_MAILTO } from "@/content/support";
import "./landing.css";

const steps = [
  ["Meet", "Introduce yourself to a group or invite people to join your idea."],
  ["Plan", "Chat privately, vote on dates and choose a route together."],
  ["Travel", "Share the journey and stay in touch for the next one."],
];

const interests = [
  ["Hiking", Mountain],
  ["Beaches", Waves],
  ["Backpacking", Backpack],
  ["Photography", Camera],
  ["Nature", Trees],
  ["Road trips", Car],
] as const;

export default function Landing() {
  const showJourneys = useSyncExternalStore(
    watchJourneys,
    () => journeysUntil() > Date.now(),
  );
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // The route is lazy-loaded, so the browser may look for this anchor before mount.
    const anchor = window.location.hash.slice(1);
    if (["intro", "why", "how-it-works"].includes(anchor)) {
      document.getElementById(anchor)?.scrollIntoView();
    }
  }, []);
  return (
    <>
      <SkipLink />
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
            <a href="#why">Why Waytowalk</a>
          </nav>
          <Link
            className="trail-login"
            to={showJourneys ? "/dashboard" : "/auth"}
          >
            {showJourneys ? "My journeys" : "Sign in"}{" "}
            <ArrowUpRight size={17} />
          </Link>
        </header>
        <main id="main-content">
          <div className="trail-story" data-trail-track>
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
                Meet people heading your way. Join a small group or start a
                fellowship of your own.
              </p>
              <div className="trail-actions">
                <Link to="/fellowships">
                  Find travel partners <ArrowRight size={19} />
                </Link>
                <Link to="/fellowships/new">
                  <Plus size={18} /> Start a fellowship
                </Link>
              </div>
              <a className="trail-scroll" href="#why">
                <ArrowDown size={17} /> Scroll to explore
              </a>
            </section>
            <section id="why">
              <div className="trail-label">Why Waytowalk</div>
              <h2>
                Free this weekend. <em>Nobody else is?</em>
              </h2>
              <p>
                You’ve picked a trail. Your friends can’t make it. Somewhere,
                another traveller is hoping to walk it too.
              </p>
              <a className="trail-next" href="#how-it-works">
                How a fellowship works <ArrowDown size={18} />
              </a>
            </section>
            <section id="how-it-works">
              <div className="trail-label">How it works</div>
              <h2>
                One trip. <em>Shared plans.</em>
              </h2>
              <p>
                A fellowship is a small group of travellers who decide where to
                go and how to get there together.
              </p>
              <ol className="trail-steps">
                {steps.map(([title, copy]) => (
                  <li key={title}>
                    <strong>{title}</strong>
                    {copy}
                  </li>
                ))}
              </ol>
            </section>
          </div>
          <section className="trail-interests" aria-labelledby="interest-title">
            <div>
              <div className="trail-label">Travel your way</div>
              <h2 id="interest-title">
                What gets you <em>out the door?</em>
              </h2>
              <p>Pick an interest to see fellowships that share it first.</p>
            </div>
            <ul>
              {interests.map(([name, Icon]) => (
                <li key={name}>
                  <Link
                    to={
                      "/fellowships?" + new URLSearchParams({ interests: name })
                    }
                  >
                    <Icon aria-hidden size={22} />
                    {name}
                    <ArrowUpRight aria-hidden size={17} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <section className="trail-purpose">
            <img src={camp} alt="" loading="lazy" />
            <div>
              <div className="trail-label">Our goal</div>
              <h2>
                Go places. <em>Find your people.</em>
              </h2>
              <p>
                We want everyone to have the chance to go, even when they don’t
                yet know who’s coming along.
              </p>
              <Link to="/fellowships">
                Meet travel partners <ArrowRight size={18} />
              </Link>
            </div>
          </section>
        </main>
        <footer>
          <strong>waytowalk</strong>
          <Link to="/guidelines">Guidelines</Link>
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/fellowships">Travel partners</Link>
          <a href={SUPPORT_MAILTO}>Contact</a>
        </footer>
      </div>
    </>
  );
}
