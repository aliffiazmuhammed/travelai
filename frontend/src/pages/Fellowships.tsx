import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, CalendarDays, MapPin, Search, Users } from "lucide-react";
import { useAuth } from "@/context/UserContext";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useFellowshipConfig } from "@/hooks/useFellowshipConfig";
import { api } from "@/services/api";

const monthLabel = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });

export default function Fellowships() {
  const [params, setParams] = useSearchParams();
  const q = (params.get("q") ?? "").trim().slice(0, 100);
  const requested = Number(params.get("page"));
  const page = Number.isInteger(requested) && requested > 0 && requested <= 10000 ? requested : 1;
  const { user, loading } = useAuth();
  const config = useFellowshipConfig();
  const groups = useQuery({
    queryKey: ["fellowships", q, page, user?._id],
    queryFn: () => api.fellowships(q, page),
    enabled: !loading && !!config.data?.recruitment,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: "always",
    refetchInterval: 60_000,
  });
  const offline = config.isPaused || groups.isPaused;
  const failed = config.isError || groups.isError;
  const showSearch = !!config.data?.recruitment;
  const results = groups.data;
  const changePage = (next: number) => {
    setParams({ ...(q && { q }), page: String(next) });
    window.scrollTo(0, 0);
  };

  return <>
    <Navbar />
    <main id="main-content" className="container mx-auto max-w-6xl px-5 pb-20 pt-24">
      <header className="mx-auto max-w-2xl text-center">
        <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">Find a fellowship</h1>
        <p className="mt-3 text-muted-foreground">Meet travellers with a trip in mind and room for company.</p>
        {showSearch && <form role="search" className="mt-6 flex gap-2" onSubmit={event => {
          event.preventDefault();
          const term = String(new FormData(event.currentTarget).get("q") ?? "").trim();
          setParams(term ? { q: term } : {});
        }}>
          <Input key={q} name="q" defaultValue={q} maxLength={100} aria-label="Destination or activity"
            placeholder="Destination or activity" className="min-w-0 rounded-full px-5" />
          <Button type="submit" className="rounded-full"><Search className="mr-2 size-4" aria-hidden="true" />Search</Button>
        </form>}
        <div className="mt-4 flex flex-wrap justify-center gap-5 text-sm font-medium text-primary">
          {q && <Link className="underline" to="/fellowships">Clear search</Link>}
          {config.data?.enabled && <Link className="underline" to="/fellowships/new">Start a fellowship</Link>}
          <Link className="underline" to="/explore">Explore trips</Link>
        </div>
      </header>
      <section aria-label="Open fellowships" className="mt-10">
        {offline || failed ? <div role="alert" className="space-y-4 text-center">
          <p>{offline ? "You’re offline. Reconnect to see open groups." : "We couldn’t load fellowships. Please try again."}</p>
          <Button variant="outline" onClick={() => void (showSearch ? groups : config).refetch()}>Try again</Button>
        </div> : config.isPending || (showSearch && groups.isPending) ?
          <p role="status" className="text-center">Looking for open groups…</p>
        : !showSearch ? <p role="status" className="text-center">Fellowship discovery is paused.</p>
        : results && <>
          {!results.items.length && <p role="status" className="text-center">
            {page > 1 ? "No more groups on this page." : q ? "No open groups match “" + q + "”. Try another destination or activity." : "No open groups yet. Check back soon."}
          </p>}
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {results.items.map(group => <Link key={group.id} to={"/fellowships/" + group.id}
              className="group flex min-w-0 flex-col gap-4 break-words rounded-2xl border bg-card p-6 shadow-sm transition-colors hover:border-primary focus-visible:ring-2 focus-visible:ring-primary">
              <div className="flex items-center gap-3 text-sm font-semibold">
                <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">{group.handle[0].toUpperCase()}</span>
                <span className="min-w-0">Hosted by @{group.handle}</span>
              </div>
              <h2 className="font-display text-2xl font-semibold">{group.title}</h2>
              <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{group.introduction}</p>
              <div className="mt-auto space-y-2 border-t pt-4 text-sm">
                <p className="flex items-center gap-2"><MapPin aria-hidden="true" className="size-4 shrink-0" /><span className="min-w-0">{group.destination}</span></p>
                <p className="flex items-center gap-2"><CalendarDays aria-hidden="true" className="size-4" />{group.month ? monthLabel.format(new Date(group.month + "-01T00:00:00Z")) : "Flexible dates"}</p>
                <p className="flex items-center gap-2"><Users aria-hidden="true" className="size-4" />{group.occupancy} of {group.capacity} travellers</p>
              </div>
              <span className="flex items-center justify-between font-semibold text-primary">View invitation <ArrowRight aria-hidden="true" className="size-4" /></span>
            </Link>)}
          </div>
          {(page > 1 || results.hasMore) && <nav aria-label="Fellowship pages" className="mt-8 flex items-center justify-center gap-4">
            <Button variant="outline" disabled={page === 1} onClick={() => changePage(page - 1)}>Previous</Button>
            <span aria-live="polite">Page {page}</span>
            <Button variant="outline" disabled={!results.hasMore} onClick={() => changePage(page + 1)}>Next</Button>
          </nav>}
        </>}
      </section>
    </main>
  </>;
}
