import { StylePreview } from "@/components/TravelStyle";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import Introduction from "@/components/Introduction";
import { useAuth } from "@/context/UserContext";
import Navbar from "@/components/Navbar";
import { formatBudget, formatMonth, formatPace } from "@/lib/format";
import { api } from "@/services/api";

export default function Invitation() {
  const { id } = useParams();
  const { user, loading } = useAuth();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["invitation", id, user?._id],
    enabled: !loading,
    queryFn: () => api.invitation(id!),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: "always",
    refetchInterval: 60_000,
  });
  return <>
    <Navbar />
    <main id="main-content" className="mx-auto max-w-2xl px-5 pb-12 pt-24">
      {loading || isLoading ? <p role="status">Loading invitation…</p>
        : isError || !data ? <div role="alert">
          <h1 className="type-section-title">Invitation unavailable</h1>
          <Link className="underline" to="/">Back home</Link>
        </div> : <article className="partner-card space-y-5 break-words rounded-2xl border bg-card p-6 sm:p-10">
          <p className="text-sm font-medium text-muted-foreground">Meet your travel partners · Hosted by{" "}
            <Link className="underline" to={"/travelers/" + encodeURIComponent(data.handle)}>@{data.handle}</Link>
          </p>
          <h1 className="type-page-title text-foreground">{data.title}</h1>
          <p>{data.destination} · {data.month ? formatMonth(data.month) : "Flexible dates"} · {data.occupancy} of {data.capacity} travellers</p>
          <p className="whitespace-pre-wrap text-base leading-relaxed">{data.introduction}</p>
          {data.travelStyle && <section className="space-y-2 rounded-xl bg-muted p-4">
            <h2 className="type-section-title">About @{data.handle}</h2>
            <StylePreview style={data.travelStyle} />
          </section>}
          <dl className="space-y-3 border-t pt-5">
            {[
              ["Starting from", data.origin],
              ["Budget per person", data.budget ? formatBudget(data.budget) : "Undecided"],
              ["Pace", formatPace(data.pace)], ["Shared interests", data.interests],
              ["Languages", data.languages], ["To decide together", data.flexibleDetails],
            ].map(([label, value]) => value && <div key={label}>
              <dt className="text-sm text-muted-foreground">{label}</dt><dd>{value}</dd>
            </div>)}
          </dl>
        </article>}
      {id && !isLoading && <Introduction key={id} id={id} invitation={isError ? undefined : data} />}
    </main>
  </>;
}
