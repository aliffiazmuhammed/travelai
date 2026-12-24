import { JourneyEmpty } from "@/components/fellowship/JourneyEmpty";
import Trail from "@/components/Trail";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  MapPin,
  Search,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "@/context/UserContext";
import Navbar from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useFellowshipConfig } from "@/hooks/useFellowshipConfig";
import { api } from "@/services/api";

const monthLabel = new Intl.DateTimeFormat("en", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function availability(count: number) {
  return count <= 0
    ? "Full"
    : count === 1
      ? "1 spot left"
      : count + " spots left";
}

function budgetLabel({
  currency,
  min,
  max,
}: {
  currency: string;
  min: number;
  max: number;
}) {
  const money = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  });
  return min === max
    ? money.format(min)
    : money.format(min) + " – " + money.format(max);
}

export default function Fellowships() {
  const [params, setParams] = useSearchParams();
  const q = (params.get("q") ?? "").trim().slice(0, 100);
  const filters = Object.fromEntries(
    ["q", "origin", "from", "to", "min", "max", "currency", "pace", "interests"]
      .map((key) => [key, params.get(key)?.trim() ?? ""])
      .filter(([, value]) => value),
  );
  const chips = [
    {
      keys: ["from", "to"],
      label: [
        filters.from && "From " + filters.from,
        filters.to && "Through " + filters.to,
      ]
        .filter(Boolean)
        .join(" "),
    },
    {
      keys: ["min", "max", "currency"],
      label:
        filters.min || filters.max
          ? (filters.currency || "INR") +
            " " +
            (filters.min || "0") +
            (filters.max ? " – " + filters.max : "+")
          : "",
    },
    { keys: ["origin"], label: filters.origin && "Leaving " + filters.origin },
    { keys: ["pace"], label: filters.pace && filters.pace + " pace" },
    {
      keys: ["interests"],
      label: filters.interests && "Prefer " + filters.interests,
    },
  ].filter((chip) => chip.label);
  const filtered = Object.keys(filters).length > 0;
  const requested = Number(params.get("page"));
  const page =
    Number.isInteger(requested) && requested > 0 && requested <= 10000
      ? requested
      : 1;
  const { user, loading } = useAuth();
  const config = useFellowshipConfig();
  const groups = useQuery({
    queryKey: ["fellowships", filters, page, user?._id],
    queryFn: () => api.fellowships(filters, page),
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
    setParams({ ...filters, page: String(next) });
    window.scrollTo(0, 0);
  };

  return (
    <>
      <Navbar />
      <main
        id="main-content"
        className="container mx-auto max-w-6xl px-5 pb-20 pt-24"
      >
        <header className="partner-discovery">
          <div className="min-w-0">
            <p className="partner-kicker">Open fellowships</p>
            <h1>
              Find your <em>travel partners.</em>
            </h1>
            {showSearch && (
              <form
                key={params.toString()}
                role="search"
                className="mt-6 text-left"
                onSubmit={(event) => {
                  event.preventDefault();
                  const next = new URLSearchParams();
                  new FormData(event.currentTarget).forEach((value, key) => {
                    if (String(value).trim())
                      next.set(key, String(value).trim());
                  });
                  if (!next.has("min") && !next.has("max"))
                    next.delete("currency");
                  const invalid =
                    (next.has("from") &&
                      next.has("to") &&
                      next.get("from")! > next.get("to")!) ||
                    (next.has("min") &&
                      next.has("max") &&
                      Number(next.get("min")) > Number(next.get("max")));
                  const message =
                    event.currentTarget.querySelector<HTMLElement>(
                      "[role=alert]",
                    )!;
                  message.textContent = "";
                  if (invalid) {
                    event.currentTarget.querySelector("details")!.open = true;
                    message.textContent =
                      "Check the month and budget ranges. Each minimum must come first.";
                    message.focus();
                    return;
                  }
                  event.currentTarget.querySelector("details")!.open = false;
                  setParams(next);
                }}
              >
                <div className="flex gap-2">
                  <Input
                    key={q}
                    name="q"
                    defaultValue={q}
                    maxLength={100}
                    aria-label="Destination"
                    placeholder="Destination"
                    className="min-w-0 rounded-full px-5"
                  />
                  <Button type="submit" className="rounded-full">
                    <Search className="mr-2 size-4" aria-hidden="true" />
                    Search
                  </Button>
                </div>
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer font-semibold text-primary">
                    Dates, budget, pace & more
                  </summary>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <label className="sm:col-span-2">
                      Shared interests
                      <Input
                        name="interests"
                        maxLength={120}
                        defaultValue={filters.interests}
                        placeholder="Hiking, photography, food"
                      />
                      <span className="mt-1 block text-xs text-muted-foreground">
                        Separate interests with commas. Groups with more in
                        common appear higher.
                      </span>
                    </label>
                    <label>
                      From month
                      <Input
                        type="month"
                        name="from"
                        defaultValue={filters.from}
                      />
                    </label>
                    <label>
                      Through month
                      <Input type="month" name="to" defaultValue={filters.to} />
                    </label>
                    <label>
                      Starting city
                      <Input
                        name="origin"
                        maxLength={80}
                        defaultValue={filters.origin}
                      />
                    </label>
                    <label>
                      Pace
                      <select
                        className="block h-10 w-full rounded-md border bg-background px-3"
                        name="pace"
                        defaultValue={filters.pace}
                      >
                        <option value="">Any pace</option>
                        <option value="relaxed">Relaxed</option>
                        <option value="balanced">Balanced</option>
                        <option value="active">Active</option>
                      </select>
                    </label>
                    <label>
                      Minimum budget
                      <Input
                        name="min"
                        type="number"
                        min="0"
                        max="100000000"
                        defaultValue={filters.min}
                      />
                    </label>
                    <label>
                      Maximum budget
                      <Input
                        name="max"
                        type="number"
                        min="0"
                        max="100000000"
                        defaultValue={filters.max}
                      />
                    </label>
                    <label>
                      Currency
                      <select
                        className="block h-10 w-full rounded-md border bg-background px-3"
                        name="currency"
                        defaultValue={filters.currency ?? "INR"}
                      >
                        {["INR", "USD", "EUR", "GBP"].map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                    <p className="text-muted-foreground">
                      Flexible dates are included. Budget searches require
                      overlapping amounts in the same currency.
                    </p>
                  </div>
                  <Button className="mt-3" type="submit">
                    Apply filters
                  </Button>
                  <p
                    role="alert"
                    tabIndex={-1}
                    className="text-sm text-destructive"
                  />
                </details>
              </form>
            )}
            {showSearch && chips.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {chips.map(({ label, keys }) => (
                  <button
                    key={keys[0]}
                    type="button"
                    aria-label={"Remove " + label}
                    className="flex min-h-10 max-w-full items-center gap-2 rounded-full border bg-card px-3 text-sm"
                    onClick={() => {
                      const next = new URLSearchParams(filters);
                      keys.forEach((key) => next.delete(key));
                      setParams(next);
                    }}
                  >
                    <span className="truncate">{label}</span>
                    <X className="size-4 shrink-0" aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-5 text-sm font-medium text-primary">
              {filtered && (
                <Link className="underline" to="/fellowships">
                  Clear search
                </Link>
              )}
              {config.data?.enabled &&
                (failed ||
                  offline ||
                  !results ||
                  results.items.length > 0 ||
                  page > 1) && (
                  <Link className="underline" to="/fellowships/new">
                    Start a fellowship
                  </Link>
                )}
              <Link className="underline" to="/explore?view=past">
                Browse past trips
              </Link>
            </div>
          </div>
          <Trail compact />
        </header>
        <section aria-label="Open fellowships" className="partner-results mt-8">
          {offline || failed ? (
            <div role="alert" className="space-y-4 text-center">
              <p>
                {offline
                  ? "You’re offline. Reconnect to see open groups."
                  : "We couldn’t load fellowships. Please try again."}
              </p>
              <Button
                variant="outline"
                onClick={() => void (showSearch ? groups : config).refetch()}
              >
                Try again
              </Button>
            </div>
          ) : config.isPending || (showSearch && groups.isPending) ? (
            <p role="status" className="text-center">
              Looking for open groups…
            </p>
          ) : !showSearch ? (
            <p role="status" className="text-center">
              Fellowship discovery is paused.
            </p>
          ) : (
            results && (
              <>
                {!results.items.length && (
                  <JourneyEmpty
                    scene="compass"
                    title={
                      page > 1
                        ? "No more groups on this page."
                        : q
                          ? "No open groups match “" + q + "”."
                          : filtered
                            ? "No groups match these filters yet."
                            : "No open groups yet"
                    }
                    description={
                      page === 1 && !filtered
                        ? "Check back soon for new invitations."
                        : undefined
                    }
                  >
                    {page === 1 && !!results.alternatives?.length && (
                      <ul className="space-y-1 text-sm text-muted-foreground">
                        {results.alternatives.map((tip) => (
                          <li key={tip}>{tip}</li>
                        ))}
                      </ul>
                    )}
                    <div className="flex flex-wrap justify-center gap-3 pt-1">
                      {filtered && (
                        <Button asChild variant="outline" size="sm">
                          <Link to="/fellowships">Reset filters</Link>
                        </Button>
                      )}
                      {page === 1 && config.data?.enabled && (
                        <Button
                          asChild
                          size="sm"
                          className="h-auto min-h-11 whitespace-normal"
                        >
                          <Link
                            to={
                              filtered
                                ? "/fellowships/new?" +
                                  new URLSearchParams(filters)
                                : "/fellowships/new"
                            }
                          >
                            {filtered
                              ? "Start with these preferences"
                              : "Start a fellowship"}
                          </Link>
                        </Button>
                      )}
                    </div>
                  </JourneyEmpty>
                )}
                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {results.items.map((group) => (
                    <Link
                      key={group.id}
                      to={"/fellowships/" + group.id}
                      className="partner-card group flex min-w-0 flex-col gap-4 break-words rounded-2xl border bg-card p-6 shadow-sm transition-colors hover:border-primary focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <div className="flex items-center gap-3 text-sm font-semibold">
                        <span
                          aria-hidden="true"
                          className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"
                        >
                          {group.handle[0]?.toUpperCase()}
                        </span>
                        <span className="min-w-0 truncate">
                          <span className="block text-xs font-normal text-muted-foreground">
                            Hosted by
                          </span>
                          @{group.handle}
                        </span>
                        <span className="ml-auto shrink-0 text-xs text-primary">
                          {availability(group.capacity - group.occupancy)}
                        </span>
                      </div>
                      <div>
                        <h2 className="line-clamp-2 font-display text-2xl font-semibold">
                          {group.title}
                        </h2>
                        <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                          {group.introduction}
                        </p>
                      </div>
                      <div className="space-y-2 text-sm">
                        <p className="flex items-center gap-2">
                          <MapPin
                            aria-hidden="true"
                            className="size-4 shrink-0"
                          />
                          <span className="truncate">{group.destination}</span>
                        </p>
                        <p className="flex items-center gap-2">
                          <CalendarDays aria-hidden="true" className="size-4" />
                          {group.month
                            ? monthLabel.format(
                                new Date(group.month + "-01T00:00:00Z"),
                              )
                            : "Flexible dates"}
                        </p>
                        <p className="flex items-center gap-2">
                          <Wallet
                            aria-hidden="true"
                            className="size-4 shrink-0"
                          />
                          {group.budget
                            ? budgetLabel(group.budget)
                            : "Budget undecided"}
                        </p>
                      </div>
                      {(group.pace || group.interests) && (
                        <div className="flex flex-wrap gap-2 text-xs font-semibold">
                          {group.pace && (
                            <span className="rounded-full bg-primary/10 px-3 py-1.5 capitalize">
                              {group.pace} pace
                            </span>
                          )}
                          {group.interests
                            ?.split(/[,;/]/)
                            .map((value) => value.trim())
                            .filter(Boolean)
                            .slice(0, 2)
                            .map((interest, index) => (
                              <span
                                key={index}
                                className="max-w-full truncate rounded-full bg-muted px-3 py-1.5"
                              >
                                {interest}
                              </span>
                            ))}
                        </div>
                      )}
                      <p className="empty:hidden text-sm font-medium text-primary">
                        {group.reasons?.find((reason) =>
                          reason.startsWith("Shared interest"),
                        )}
                      </p>
                      <span className="mt-auto flex items-center justify-between border-t pt-4 font-semibold text-primary">
                        Meet the group{" "}
                        <ArrowRight aria-hidden="true" className="size-4" />
                      </span>
                    </Link>
                  ))}
                </div>
                {(page > 1 || results.hasMore) && (
                  <nav
                    aria-label="Fellowship pages"
                    className="mt-8 flex items-center justify-center gap-4"
                  >
                    <Button
                      variant="outline"
                      disabled={page === 1}
                      onClick={() => changePage(page - 1)}
                    >
                      Previous
                    </Button>
                    <span aria-live="polite">Page {page}</span>
                    <Button
                      variant="outline"
                      disabled={!results.hasMore}
                      onClick={() => changePage(page + 1)}
                    >
                      Next
                    </Button>
                  </nav>
                )}
              </>
            )
          )}
        </section>
      </main>
    </>
  );
}
