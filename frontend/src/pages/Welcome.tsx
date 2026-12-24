import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { JourneyIllustration } from "@/components/fellowship/JourneyEmpty";
import { useFellowshipConfig } from "@/hooks/useFellowshipConfig";

const choices = [
  {
    scene: "compass",
    capability: "showDiscovery",
    label: "Find a fellowship",
    to: "/fellowships",
    description:
      "Browse invitations and introduce yourself to a group heading your way.",
  },
  {
    scene: "tent",
    capability: "showCreation",
    label: "Start a fellowship",
    to: "/fellowships/new",
    description:
      "Share a trip idea. Keep it private until you’re ready to invite others.",
  },
] as const;

export default function Welcome() {
  const config = useFellowshipConfig();
  const available = choices.filter((choice) => config[choice.capability]);
  return (
    <>
      <Navbar />
      <main
        id="main-content"
        className="container mx-auto max-w-4xl space-y-7 px-5 pb-20 pt-24 text-center sm:space-y-10"
      >
        <header className="mx-auto max-w-xl space-y-3">
          <p className="partner-kicker">Welcome to Waytowalk</p>
          <h1 className="font-display text-4xl sm:text-5xl">
            Who will you <em>travel with?</em>
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            A fellowship is a small group of travellers who choose a
            destination, make plans and share costs together.
          </p>
        </header>
        {config.isPaused || config.isError ? (
          <div role="alert" className="space-y-3">
            <p>We couldn’t load fellowship options.</p>
            <Button variant="outline" onClick={() => void config.refetch()}>
              Try again
            </Button>
          </div>
        ) : config.isPending ? (
          <p role="status">Loading your options…</p>
        ) : available.length ? (
          <nav
            aria-label="Get started"
            className="flex flex-col items-stretch justify-center gap-4 sm:flex-row"
          >
            {available.map((choice) => (
              <Link
                key={choice.to}
                replace
                to={choice.to}
                aria-label={choice.label}
                className="group flex min-w-0 flex-1 items-center gap-3 rounded-3xl border bg-card p-4 text-left transition-colors hover:border-primary focus-visible:ring-2 focus-visible:ring-primary sm:max-w-sm sm:flex-col sm:p-7 sm:text-center"
              >
                <div className="w-20 shrink-0 sm:w-auto [&_svg]:h-auto sm:[&_svg]:h-28">
                  <JourneyIllustration scene={choice.scene} />
                </div>
                <div className="space-y-2">
                  <h2 className="font-display text-xl font-semibold sm:text-2xl">
                    {choice.label}{" "}
                    <ArrowRight
                      aria-hidden
                      className="inline size-4 text-primary"
                    />
                  </h2>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {choice.description}
                  </p>
                </div>
              </Link>
            ))}
          </nav>
        ) : (
          <p role="status">
            Fellowships are paused. You can still plan a trip or set up your
            profile.
          </p>
        )}
        <nav
          aria-label="Other ways to start"
          className="flex flex-wrap items-center justify-center gap-x-6 text-sm font-semibold text-primary"
        >
          <Link
            to="/profile#travel-style"
            replace
            className="py-3 hover:underline"
          >
            Set my travel style
          </Link>
          <Link to="/dashboard" replace className="py-3 hover:underline">
            Go to My journeys
          </Link>
        </nav>
      </main>
    </>
  );
}
