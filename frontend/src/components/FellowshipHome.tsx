import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { ArrowRight, CalendarDays, Users } from "lucide-react";
import { useAuth } from "@/context/UserContext";
import { useFellowshipConfig } from "@/hooks/useFellowshipConfig";
import { usePartnerAccess } from "@/hooks/usePartnerAccess";
import { api } from "@/services/api";
import Navbar from "@/components/Navbar";
import { AppImage } from "@/components/ui/app-image";
import { Button } from "@/components/ui/button";
import hike from "@/assets/hero-group-hike.jpg";

const month = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });

function OpenGroups({ creation }: { creation: boolean }) {
  const { user, loading } = useAuth();
  const groups = useQuery({
    queryKey: ["fellowships", "home", user?._id],
    queryFn: () => api.fellowships({ limit: "3" }, 1),
    enabled: !loading, retry: false, gcTime: 0, refetchInterval: 60000,
  });
  return <section className="py-12 sm:py-16" aria-labelledby="open-groups">
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h2 id="open-groups" className="font-display text-3xl font-semibold">Looking for company</h2>
      <Link className="inline-flex items-center gap-2 font-medium text-primary hover:underline" to="/fellowships">
        All fellowships <ArrowRight aria-hidden className="size-4" />
      </Link>
    </div>
    {groups.isError || groups.isPaused ? <div role="alert">
      {groups.isPaused ? "Reconnect to see open groups." : "We couldn't load open groups."}
      <Button variant="link" onClick={() => void groups.refetch()}>Retry</Button>
    </div> : groups.isPending ? <p role="status">Finding open groups...</p>
      : !groups.data.items.length ? <p role="status">No open groups yet. {creation &&
        <Link className="underline" to="/fellowships/new">Invite travellers to join your idea</Link>}</p>
      : <div className="grid gap-4 md:grid-cols-3">
        {groups.data.items.map(group => <Link key={group.id} to={"/fellowships/" + group.id}
          className="flex min-w-0 flex-col gap-3 break-words rounded-2xl border bg-card p-6 hover:border-primary focus-visible:ring-2 focus-visible:ring-primary">
          <p className="text-sm font-medium text-primary">{group.destination} · @{group.handle}</p>
          <h3 className="font-display text-2xl font-semibold">{group.title}</h3>
          <p className="mb-4 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{group.introduction}</p>
          <div className="mt-auto flex flex-wrap items-center gap-2 border-t pt-4 text-sm">
            <CalendarDays aria-hidden className="size-4" />
            {group.month ? month.format(new Date(group.month + "-01T00:00:00Z")) : "Flexible dates"}
            <Users aria-hidden className="ml-auto size-4" />{group.occupancy} of {group.capacity}
          </div>
        </Link>)}
      </div>}
  </section>;
}

export default function FellowshipHome() {
  const { showDiscovery, showCreation } = useFellowshipConfig();
  const { isAuthenticated } = useAuth();
  const partner = usePartnerAccess();
  return <>
    <Navbar />
    <main id="main-content" tabIndex={-1} className="container mx-auto max-w-6xl px-5 pt-24">
      <section className="relative isolate overflow-hidden rounded-3xl bg-[#102D26] px-6 py-12 text-white sm:px-12 sm:py-20">
        <AppImage src={hike} alt="" priority width={1920} height={1080}
          className="absolute inset-0 -z-20 h-full w-full object-cover object-center" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/60 to-black/35" />
        <p className="mb-5 text-sm font-semibold tracking-wide">Travel together</p>
        <h1 className="max-w-xl font-display text-4xl font-medium leading-tight tracking-tight sm:text-6xl">
          Find your people for the next trip.
        </h1>
        <p className="mt-5 max-w-md text-base leading-7">
          {showDiscovery ? "Meet travellers with a shared destination or interest. Introduce yourself, join the group and plan together."
            : "Discovery is paused. You can still work on a private plan or return to your journeys."}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          {showDiscovery && <Button asChild size="lg" className="rounded-full bg-white text-black hover:bg-white/90">
            <Link to="/fellowships">Discover fellowships <ArrowRight aria-hidden className="ml-2 size-4" /></Link>
          </Button>}
          {showCreation && <Button asChild size="lg" className="rounded-full border border-white/80 bg-black/30 text-white hover:bg-black/60">
            <Link to="/fellowships/new">Start a fellowship</Link>
          </Button>}
          <Link className="inline-flex min-h-11 items-center px-2 text-sm font-medium underline underline-offset-4" to="/plan">Plan privately</Link>
        </div>
      </section>
      {showDiscovery && <OpenGroups creation={showCreation} />}
      <section id="how-it-works" className="mb-12 rounded-2xl bg-muted p-6 sm:p-10">
        <h2 className="font-display text-3xl font-semibold">How it works</h2>
        <ol className="mt-6 grid gap-6 sm:grid-cols-3">
          {[
            ["1. Share an idea", "A place or an activity is enough. Dates can stay flexible."],
            ["2. Meet the group", "Send a short introduction. The host decides who joins."],
            ["3. Plan together", "Once accepted, use the private group chat to agree on the details."],
          ].map(([title, body]) => <li key={title}><h3 className="font-semibold">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{body}</p></li>)}
        </ol>
      </section>
    </main>
    <footer className="border-t">
      <div className="container mx-auto grid max-w-6xl gap-8 px-5 py-10 text-sm sm:grid-cols-3">
        <nav aria-label="Planning" className="grid content-start gap-3">
          <h2 className="font-semibold">Planning</h2>
          <Link to="/plan">Plan privately</Link><Link to="/explore?view=past">Browse past plans</Link>
          <Link to="/explore">Explore trips and events</Link>
        </nav>
        <nav aria-label="Partners" className="grid content-start gap-3">
          <h2 className="font-semibold">For partners</h2>
          <Link to="/agencies">Agency directory</Link>
          {partner.status !== "disabled" && partner.status !== "loading" && <Link to="/agencies/apply">{partner.entryLabel}</Link>}
          {partner.workspace && <Link to="/agency/login">Agency sign in</Link>}
          {isAuthenticated && <Link to="/enquiries">Partner enquiries</Link>}
        </nav>
        <nav aria-label="Community" className="grid content-start gap-3">
          <h2 className="font-semibold">Community</h2>
          <Link to="/guidelines">Community guidelines</Link><Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link>
        </nav>
      </div>
    </footer>
  </>;
}
