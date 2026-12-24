import React, { Suspense, lazy, useState, useEffect } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WorkspaceHeader } from "@/components/fellowship/WorkspaceHeader";
import { WorkspacePanel } from "@/components/fellowship/WorkspacePanel";
import { dashboardSection, workspaceLink } from "@/lib/fellowshipWorkspace";
import Navbar from "@/components/Navbar";
import { TravellerBreadcrumbs } from "@/components/traveller/TravellerBreadcrumbs";
import { api } from "@/services/api";
import { toast } from "sonner";
import { Journeys } from "@/components/dashboard/Journeys";
import { MyTripsView } from "@/components/dashboard/MyTripsView";
import { TripsGridSkeleton, ItinerarySkeleton } from "@/components/dashboard/TripSkeletons";
import { AsyncErrorPanel, AsyncLiveStatus } from "@/components/states/AsyncState";
import { useAuth } from "@/context/UserContext";
import { useTripAccess } from "@/hooks/useTripAccess";
import { IntroductionQueue } from "@/components/IntroductionQueue";
import { RecruitmentControls } from "@/components/RecruitmentControls";
import { useFellowshipConfig } from "@/hooks/useFellowshipConfig";
import { isRevConflict, toastConflict } from "@/lib/conflicts";
import { PRIVATE_JOURNEY_COPY } from "@/lib/accessDenied";
import { accessFailureOf } from "@/lib/asyncError";
import { formatBudget, formatDateRange, formatMonth } from "@/lib/format";
import type { Trip, ItineraryData, TripFeedback } from "@/types/trip";
import type { TripPublicationState } from "@/types/gallery";

const ItineraryDisplay = lazy(() => import("@/components/ItineraryDisplay"));
const JourneyConfirmationCard = lazy(() =>
  import("@/components/fellowship/JourneyConfirmationCard").then((module) => ({
    default: module.JourneyConfirmationCard,
  }))
);

const PrivatePlanRecruitmentDialog = lazy(() =>
  import("@/components/fellowship/PrivatePlanRecruitmentDialog").then((module) => ({
    default: module.PrivatePlanRecruitmentDialog,
  }))
);

/** A fellowship that failed to open or is missing from the viewer's list. No
 * error means the list loaded without it: not a member, or it was removed. */
function FellowshipUnavailable({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const failure = error ? accessFailureOf(error) : "denied";
  return (
    <div role="alert" className="space-y-4">
      <p>
        {failure === "denied"
          ? PRIVATE_JOURNEY_COPY
          : failure === "offline"
            ? "This fellowship didn't load. Check your connection and try again."
            : "This fellowship didn't load. Try again."}
      </p>
      {failure !== "denied" && (
        <Button variant="outline" className="mr-4" onClick={onRetry}>Try again</Button>
      )}
      <Link className="underline" to="/dashboard">My journeys</Link>
    </div>
  );
}

function Dashboard({workspaceId}: {workspaceId:string | null}) {
  const location = useLocation();
  const section = dashboardSection(location.search);
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const { user } = useAuth();
  const creation = useFellowshipConfig();

  const [trips, setTrips] = useState<Trip[]>([]);
  const [deletedTrips, setDeletedTrips] = useState<Trip[]>([]);
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null);
  // A header link can reopen the library while a detail is mounted on this route.
  useEffect(() => {
    if (!workspaceId && navigationType !== "REPLACE" && !location.state) {
      setSelectedTrip(null);
    }
  }, [location.key, location.state, navigationType, workspaceId]);

  const [openJoinQueue, setOpenJoinQueue] = useState(false);
  const introductionTarget = React.useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (openJoinQueue) {
      introductionTarget.current?.focus({ preventScroll: true });
      introductionTarget.current?.scrollIntoView({ block: "start" });
    }
  }, [openJoinQueue, selectedTrip?._id]);
  const [recruitDialogOpen, setRecruitDialogOpen] = useState(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<unknown | null>(null);
  // Last failed full-trip fetch, so a fellowship link can tell a private or
  // removed journey apart from a dropped connection.
  const [openError, setOpenError] = useState<unknown | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Milestone 6 §3.8: role → UI gating. Cosmetic only — the server enforces.
  const access = useTripAccess(selectedTrip, user?._id);
  const journeysEnabled = !!user && creation.data?.navigation === true;
  const tripsWithRequests = trips.filter((trip) => trip.role === "owner" && (trip.pendingJoinRequests ?? 0) > 0);

  // Fetch all user trips on mount
  useEffect(() => {
    loadTrips();
    void loadDeletedTrips();
    // E4a (F10): collaborators' writes surface without a manual refresh —
    // refetch on tab focus/visibility plus a gentle poll while this screen
    // is mounted. Failures stay silent; the last known list remains shown.
    const refetchQuietly = () => {
      if (!document.hidden) {
        void refreshTripsQuietly();
        void refreshTrashQuietly();
      }
    };
    window.addEventListener("focus", refetchQuietly);
    document.addEventListener("visibilitychange", refetchQuietly);
    const interval = setInterval(refetchQuietly, 20000);
    return () => {
      window.removeEventListener("focus", refetchQuietly);
      document.removeEventListener("visibilitychange", refetchQuietly);
      clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadTrips = async (showSpinner = true) => {
    try {
      if (showSpinner) setLoading(true);
      const data = await api.getTrips();
      setTrips(data);
      setLoadError(null);

      // Preserve the open idea across reloads, but only while it is still in
      // the current account's library. Never render a cached private record.
      const ideaId = workspaceId || location.state?.ideaId;
      const idea = data.find((row) => (workspaceId ? row.fellowship && row.workspace !== "agency" : row.isIdeaDraft || row.fellowship) && row._id === ideaId);
      if (idea) {
        await handleSelectTrip(idea, location.state?.reviewRequests === true);
        return;
      }

      if (workspaceId) return;

      // If passed state from TripPlanner, open the EXACT trip it created.
      // The old title match could open a different trip with the same title.
      const handoff = location.state as
        | { tripId?: string; itinerary?: ItineraryData }
        | null;
      const handoffTripId = handoff?.tripId;
      const handoffItinerary = handoff?.itinerary;

      if (handoffTripId || handoffItinerary) {
        let opened = false;

        if (handoffTripId) {
          try {
            // E5 (F16): list rows are summaries — fetch the full document.
            setSelectedTrip(await api.getTrip(handoffTripId, true));
            opened = true;
          } catch (err) {
            console.error("Failed to open the generated trip by id:", err);
          }
        }

        // Compatibility fallback for hand-offs created before tripId existed.
        if (!opened && handoffItinerary) {
          const found = data.find(
              (t) => !t.isIdeaDraft && t.tripDetails?.trip_title === handoffItinerary.trip_title
          );
          if (found) {
            try {
              setSelectedTrip(await api.getTrip(found._id, true));
              opened = true;
            } catch (err) {
              console.error("Failed to open the generated trip by title:", err);
            }
          }
        }

        if (!opened && handoffItinerary) {
          // Last-resort read-only preview: never leave the user staring at
          // nothing if the follow-up fetch failed.
          setSelectedTrip({
            _id: "temp-" + Date.now(),
            title: handoffItinerary.trip_title,
            status: "planned",
            tripDetails: handoffItinerary,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          opened = true;
        }

        if (!opened) {
          toast.error(
            "Your trip was created, but it could not be opened. Refresh your library."
          );
        }

        // Consume the hand-off so a later quiet refresh doesn't reselect.
        // URL-only navigate (`Partial<Path>` has no `state`); the hand-off is
        // one-shot so a refresh arriving with no state is legitimate too.
        navigate(`${location.pathname}${location.search}${location.hash}`, {
          replace: true,
        });
      }
    } catch (err) {
      console.error("Failed to fetch trips:", err);
      // A failure is shown in the content area, not only as a toast. When the
      // last known list is still on screen, a quiet refresh keeps it instead.
      setLoadError(err);
    } finally {
      if (showSpinner) setLoading(false);
    }
  };

  /** M7.7: trash is an additive section; a failure must not hide the library. */
  const loadDeletedTrips = async () => {
    try {
      setDeletedTrips(await api.getDeletedTrips());
    } catch (err) {
      console.error("Failed to fetch Recently deleted:", err);
    }
  };

  const refreshTrashQuietly = async () => {
    try {
      setDeletedTrips(await api.getDeletedTrips());
    } catch {
      /* silent — keep the last known trash list */
    }
  };

  /** E5 (F16): open a trip from the library via the full-document fetch. */
  const [openingDetail, setOpeningDetail] = useState<boolean>(false);
  const handleSelectTrip = async (trip: Trip, showJoinQueue = false) => {
    setOpeningDetail(true);
    try {
      const detail = await api.getTrip(trip._id, true);
      if (!workspaceId && detail.isIdeaDraft && location.state?.ideaId !== detail._id) {
        navigate(location, { replace: true, state: { ideaId: detail._id } });
      }
      setOpenJoinQueue(showJoinQueue && detail.role === "owner" && detail.workspace !== "agency");
      setSelectedTrip(detail);
      setOpenError(null);
    } catch (err) {
      console.error("Failed to open trip:", err);
      setOpenError(err);
      toast.error((err instanceof Error && err.message) || "Could not open this trip. Please try again.");
    } finally {
      setOpeningDetail(false);
    }
  };

  /**
   * E4a: silent refresh — list, plus (if a trip is open) its fresh `rev` and
   * role. E5 (F16) note: list rows are LEAN summaries with no
   * `day_by_day_itinerary`/`budget_breakdown`, so they must never be swapped
   * wholesale into the open trip — only the freshness fields are merged onto
   * the full document already held in state. (This was the "details vanish
   * after ~20s" bug.)
   */
  const refreshTripsQuietly = async () => {
    try {
      const data = await api.getTrips();
      setTrips(data);
      setLoadError(null);
      setSelectedTrip((prev) => {
        if (!prev || prev._id.startsWith("temp-")) return prev;
        const fresh = data.find((t) => t._id === prev._id);
        if (!fresh) return (prev.isIdeaDraft || prev.fellowship) ? null : prev;
        return {
          ...prev,
          ...((prev.isIdeaDraft || prev.fellowship) && { confirmedDatePolls: fresh.confirmedDatePolls, endDate: fresh.endDate, recruitment: fresh.recruitment, fellowship: fresh.fellowship,
            invitationExpiresAt: fresh.invitationExpiresAt, renewalReminderAt: fresh.renewalReminderAt }),
          rev: typeof fresh.rev === "number" ? fresh.rev : prev.rev,
          role: fresh.role ?? prev.role,
          members: fresh.members ?? prev.members,
          status: fresh.status ?? prev.status,
          startDate: fresh.startDate ?? prev.startDate,
          hasEdited: fresh.hasEdited ?? prev.hasEdited,
          version: fresh.version ?? prev.version,
        };
      });
    } catch {
      /* silent — offline polishing */
    }
  };

  // Duplicate Trip Handler
  const handleDuplicateTrip = async (tripId: string) => {
    try {
      const duplicated = await api.duplicateTrip(tripId);
      toast.success("Trip duplicated successfully as a new draft!");
      setTrips((prev) => [duplicated, ...prev]);
    } catch (err) {
      console.error("Failed to duplicate trip:", err);
      toast.error((err instanceof Error && err.message) || "Failed to duplicate trip.");
    }
  };

  // Delete Trip Handler — owner-only on the server; mirrored here so a shared
  // member never sees a doomed confirm dialog.
  const handleDeleteTrip = async (tripId: string) => {
    const trip = trips.find((t) => t._id === tripId);
    if (trip?.role && trip.role !== "owner") {
      toast.error("Only the trip owner can delete it. Use “Duplicate” for your own copy.");
      return;
    }
    try {
      await api.deleteTrip(tripId);
      // C-07: soft delete is reversible, so the toast offers a real Undo.
      toast.success("Trip moved to Recently deleted.", {
        action: {
          label: "Undo",
          onClick: () => {
            void handleRestoreTrip(tripId).catch(() => {
              /* handleRestoreTrip already surfaced the failure */
            });
          },
        },
      });
      setTrips((prev) => prev.filter((t) => t._id !== tripId));
      if (trip) {
        setDeletedTrips((prev) => [
          {
            ...trip,
            isDeleted: true,
            deletedAt: new Date().toISOString(),
            shareId: undefined,
            isPublic: false,
          },
          ...prev.filter((t) => t._id !== tripId),
        ]);
      } else {
        void loadDeletedTrips();
      }
      if (selectedTrip?._id === tripId) {
        setSelectedTrip(null);
      }
    } catch (err) {
      console.error("Failed to delete trip:", err);
      toast.error((err instanceof Error && err.message) || "Failed to delete trip.");
    }
  };

  // M7.7: restore a deleted trip. The server keeps the old share link/invites
  // revoked, so the owner must deliberately share again if they want that.
  const handleRestoreTrip = async (tripId: string) => {
    try {
      const restored = await api.restoreTrip(tripId);
      setDeletedTrips((prev) => prev.filter((t) => t._id !== tripId));
      setTrips((prev) => [restored, ...prev.filter((t) => t._id !== tripId)]);
      toast.success("Trip restored to your library.");
    } catch (err) {
      console.error("Failed to restore trip:", err);
      toast.error((err instanceof Error && err.message) || "Failed to restore trip.");
      throw err;
    }
  };

  // M7.7: permanent delete. The server cascades chat, polls, decisions and
  // receipts; this cannot be undone.
  const handlePurgeTrip = async (tripId: string) => {
    try {
      await api.purgeTrip(tripId);
      setDeletedTrips((prev) => prev.filter((t) => t._id !== tripId));
      toast.success("Trip permanently deleted.");
    } catch (err) {
      console.error("Failed to permanently delete trip:", err);
      toast.error((err instanceof Error && err.message) || "Failed to permanently delete trip.");
      throw err;
    }
  };

  // Status Change Handler in Itinerary View
  const handleStatusChange = async (
    newStatus: "draft" | "planned" | "ongoing" | "completed"
  ) => {
    if (!selectedTrip || selectedTrip._id.startsWith("temp-")) return;
    try {
      const updated = await api.updateTrip(selectedTrip._id, {
        status: newStatus,
      });
      setSelectedTrip(updated);
      setTrips((prev) =>
        prev.map((t) => (t._id === updated._id ? updated : t))
      );
      toast.success(`Trip status updated to "${newStatus}"`);
    } catch (err) {
      console.error("Failed to update status:", err);
      if (isRevConflict(err)) {
        toastConflict(err, () => reloadSelectedTrip());
      } else {
        toast.error("Could not update trip status.");
      }
    }
  };

  // Save Changes Handler for edited itinerary details
  const handleSaveTrip = async (updatedDetails: ItineraryData, baseRev?: number) => {
    if (!selectedTrip || selectedTrip._id.startsWith("temp-")) return;
    try {
      setIsSaving(true);
      // M7.2: editors save content through the editor-ranked endpoint; the
      // owner-only `PUT /:id` remains reserved for title/status changes.
      const updated = await api.saveTripItinerary(
        selectedTrip._id,
        updatedDetails,
        baseRev ?? selectedTrip.rev
      );
      setSelectedTrip(updated);
      setTrips((prev) =>
        prev.map((t) => (t._id === updated._id ? updated : t))
      );
      toast.success("Changes saved successfully to your trip!");
    } catch (err) {
      console.error("Failed to save trip:", err);
      if (isRevConflict(err)) {
        toastConflict(err, () => reloadSelectedTrip());
      } else {
        toast.error("Could not save changes. Please try again.");
      }
      throw err;
    } finally {
      setIsSaving(false);
    }
  };

  /** E4: 409 recovery — refetch the selected trip and swap it in wholesale. */
  const reloadSelectedTrip = async () => {
    if (!selectedTrip || selectedTrip._id.startsWith("temp-")) return;
    try {
      const fresh = await api.getTrip(selectedTrip._id);
      handleTripUpdated(fresh);
      toast.success("Reloaded the latest version of this trip.");
    } catch (err) {
      console.error("Failed to reload trip:", err);
      toast.error((err instanceof Error && err.message) || "Could not reload the trip.");
    }
  };

  // Sync a server-updated trip (granular edit or version restore) into local state
  const handleTripUpdated = (updated: Trip) => {
    setSelectedTrip(updated);
    setTrips((prev) => prev.map((t) => (t._id === updated._id ? updated : t)));
  };

  /** M7.2: keep the open trip's share token in sync after generate/revoke. */
  const handleShareIdChange = (shareId?: string) => {
    const id = selectedTrip?._id;
    if (!id) return;
    setSelectedTrip((prev) =>
      prev && prev._id === id ? { ...prev, shareId } : prev
    );
    setTrips((prev) =>
      prev.map((t) => (t._id === id ? { ...t, shareId } : t))
    );
  };

  /** M8 G2: keep the open trip's gallery state in sync after publish/unpublish. */
  const handlePublicationChange = (state: TripPublicationState) => {
    const id = selectedTrip?._id;
    if (!id) return;
    const patch = {
      visibility: state.visibility,
      publishedAt: state.publishedAt,
      gallery: state.gallery,
    };
    setSelectedTrip((prev) => (prev && prev._id === id ? { ...prev, ...patch } : prev));
    setTrips((prev) => prev.map((t) => (t._id === id ? { ...t, ...patch } : t)));
  };

  // Merge a submitted rating into local state (feedback endpoint returns just the rating)
  const handleFeedbackSubmitted = (feedback: TripFeedback) => {
    setSelectedTrip((prev) => (prev ? { ...prev, feedback } : prev));
    setTrips((prev) =>
      prev.map((t) => (t._id === selectedTrip?._id ? { ...t, feedback } : t))
    );
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Navbar />

      <main id="main-content" tabIndex={-1} className="flex-1 container mx-auto px-4 pt-24 pb-16">
        <AsyncLiveStatus message={loading ? "Loading your trips…" : null} />
        {/* E5 (F16): opening a card fetches the full document. Show the shape
            of the itinerary that is about to render instead of a spinner veil,
            so the transition feels like the page loading, not a stall. */}
        <DialogPrimitive.Root open={Boolean(openingDetail)}>
          <DialogPrimitive.Portal>
            <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm" />
            <DialogPrimitive.Content
              aria-busy="true"
              aria-describedby={undefined}
              onInteractOutside={(event) => event.preventDefault()}
              onEscapeKeyDown={(event) => event.preventDefault()}
              className="fixed inset-0 z-50 overflow-y-auto px-4 pt-24 focus:outline-none"
            >
              <DialogPrimitive.Title className="sr-only">
                Opening your itinerary
              </DialogPrimitive.Title>
              <ItinerarySkeleton />
            </DialogPrimitive.Content>
          </DialogPrimitive.Portal>
        </DialogPrimitive.Root>
        {loading ? (
          <div className="mx-auto max-w-6xl space-y-6">
            {/* Mirrors the my-trips header: crumb, serif title, one quiet line,
                actions on the right, then the tab/search rail. */}
            <div className="space-y-4">
              <div className="h-3 w-24 rounded skeleton-shimmer" />
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="space-y-2">
                  <div className="h-10 w-56 rounded-lg skeleton-shimmer" />
                  <div className="h-3 w-72 max-w-full rounded skeleton-shimmer" />
                </div>
                <div className="flex items-center gap-2">
                  <div className="h-11 w-40 rounded-xl skeleton-shimmer" />
                  <div className="h-11 w-40 rounded-xl skeleton-shimmer" />
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="h-10 w-72 max-w-full rounded-full skeleton-shimmer" />
              <div className="h-11 w-full rounded-xl skeleton-shimmer lg:w-[340px]" />
            </div>
            <TripsGridSkeleton />
            <p role="status" className="sr-only">
              Loading your trips…
            </p>
          </div>
        ) : !selectedTrip && trips.length === 0 && loadError ? (
          <AsyncErrorPanel
            className="mx-auto mt-6 max-w-2xl"
            error={loadError}
            subject="your trips"
            onRetry={() => void loadTrips(true)}
          />
        ) : workspaceId && !selectedTrip ? (
          <FellowshipUnavailable error={loadError ?? openError} onRetry={() => void loadTrips()} />
        ) : selectedTrip ? (
          /* SINGLE TRIP DETAIL VIEW */
          <div className="space-y-6">
            {selectedTrip.fellowship ? <WorkspaceHeader trip={selectedTrip} active={section} /> : <TravellerBreadcrumbs
              items={[
                { label: "My Trips", to: "/dashboard" },
                {
                  label:
                    selectedTrip.title ||
                    selectedTrip.tripDetails?.trip_title ||
                    "Trip",
                },
              ]}
            />}
            {selectedTrip.clonedFrom && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-primary/20 bg-primary/5 px-4 py-3 text-xs text-foreground/80">
                <Copy className="h-4 w-4 shrink-0 text-primary" />
                <span>
                  Cloned from{" "}
                  <Link
                    to={`/travelers/${encodeURIComponent(
                      selectedTrip.clonedFrom.ownerHandle
                    )}`}
                    className="font-bold text-primary hover:underline"
                  >
                    @{selectedTrip.clonedFrom.ownerHandle}
                  </Link>
                  ’s published itinerary. This copy is yours to edit.
                </span>
              </div>
            )}
            {selectedTrip.fellowship && (section === "expenses" || (section === "itinerary" && selectedTrip.isIdeaDraft)) ? (
              <WorkspacePanel trip={selectedTrip} section={section} canEdit={access.canEdit} onUpdated={handleTripUpdated} />
            ) : selectedTrip.isIdeaDraft ? (
              <section className="mx-auto max-w-5xl space-y-4 rounded-2xl border bg-card p-6" aria-label="Journey overview">
                <p className="text-sm text-muted-foreground">Private trip · Only members can see the plan</p>
                {!selectedTrip.fellowship && <h1 className="type-page-title text-foreground">{selectedTrip.title}</h1>}
                <p className="font-medium">{selectedTrip.confirmedDatePolls?.length && selectedTrip.startDate && selectedTrip.endDate
                  ? "Agreed dates: " + formatDateRange(selectedTrip.startDate, selectedTrip.endDate)
                  : "Still to decide: travel dates"}</p>
                {selectedTrip.fellowship ? (
                  <div className="space-y-3 break-words">
                    <p>{selectedTrip.fellowship.destination} · {selectedTrip.fellowship.month ? formatMonth(selectedTrip.fellowship.month) : "Flexible dates"} · Up to {selectedTrip.fellowship.capacity} travellers</p>
                    <p className="whitespace-pre-wrap">{selectedTrip.fellowship.introduction}</p>
                    <p>{selectedTrip.fellowship.budget
                      ? `${formatBudget(selectedTrip.fellowship.budget)} per person`
                      : "Budget undecided"}</p>
                  </div>
                ) : <p>No itinerary yet. Dates, budget and route are still open.</p>}
                {!selectedTrip.fellowship && access.canEdit && (
                  <Button asChild variant="outline" className="mr-3"><Link to={`/fellowships/${selectedTrip._id}/plan`}>Create manual itinerary</Link></Button>
                )}
                {selectedTrip.role === "owner" && selectedTrip.fellowship && (
                  <>
                  <div ref={introductionTarget} tabIndex={-1} className="scroll-mt-24">
                    <IntroductionQueue key={selectedTrip._id} trip={selectedTrip}
                      enabled={!!creation.data?.recruitment} onDecision={async () => {
                        await refreshTripsQuietly();
                        const updated = await api.getTrip(selectedTrip._id, true);
                        setSelectedTrip(prev => prev?._id === updated._id ? updated : prev);
                      }} />
                  </div>
                  <RecruitmentControls key={"controls-" + selectedTrip._id} trip={selectedTrip}
                    enabled={!!creation.data?.recruitment}
                    onChange={patch => setSelectedTrip(prev => prev?._id === selectedTrip._id ? { ...prev, ...patch } : prev)} />
                  </>
                )}
                {creation.data?.enabled && selectedTrip.recruitment !== "open" && selectedTrip.role === "owner" && (
                  <Button asChild className="mr-3"><Link to={`/fellowships/${selectedTrip._id}/edit`}>Edit idea</Link></Button>
                )}
                {!selectedTrip.fellowship && <Button variant="outline" onClick={() => {
                  setSelectedTrip(null);
                  navigate(location, { replace: true, state: null });
                }}>Back to my trips</Button>}
              </section>
            ) : (
            <div className="space-y-6">
              {selectedTrip.fellowship && section === "overview" && (
                <section className="mx-auto max-w-5xl space-y-4 rounded-2xl border bg-card p-5" aria-label="Fellowship group">
                  <p className="whitespace-pre-wrap break-words">{selectedTrip.fellowship.introduction}</p>
                  <p className="text-sm text-muted-foreground">{selectedTrip.members?.length || 1} of {selectedTrip.fellowship.capacity} travellers</p>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-muted-foreground">Private fellowship plan · Only members can see this itinerary</p>
                      <p className="text-sm font-medium">
                        {selectedTrip.confirmedDatePolls?.length && selectedTrip.startDate && selectedTrip.endDate
                          ? `Agreed dates: ${formatDateRange(selectedTrip.startDate, selectedTrip.endDate)}`
                          : selectedTrip.startDate && selectedTrip.endDate
                            ? `Planned dates: ${formatDateRange(selectedTrip.startDate, selectedTrip.endDate)}`
                            : "Dates still flexible"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {access.canEdit && !selectedTrip.cancelledAt && selectedTrip.status !== "completed" && (
                        <Button asChild size="sm" variant="outline">
                          <Link to={`/fellowships/${selectedTrip._id}/plan`}>Plan details</Link>
                        </Button>
                      )}
                      {access.isOwner && !selectedTrip.cancelledAt && selectedTrip.rev && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive"
                          onClick={async () => {
                            const reason = window.prompt("Optional note for members about cancelling this trip:") ?? "";
                            if (!window.confirm("Cancel this trip and close recruitment? Members and expense records stay intact.")) return;
                            try {
                              handleTripUpdated(await api.cancelTrip(selectedTrip._id, selectedTrip.rev!, reason || undefined, Boolean(selectedTrip.isIdeaDraft)));
                              toast.success("Trip cancelled. Members keep access to chat and balances.");
                            } catch (err) {
                              toast.error((err instanceof Error && err.message) || "Could not cancel this trip.");
                            }
                          }}
                        >
                          Cancel trip
                        </Button>
                      )}
                    </div>
                  </div>
                  {selectedTrip.cancelledAt && (
                    <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                      Trip cancelled{selectedTrip.cancellationReason ? `: ${selectedTrip.cancellationReason}` : "."} Recruitment is closed. Existing members and unsettled balances remain accessible.
                    </div>
                  )}
                  {selectedTrip.role === "owner" && (
                    <>
                      <div ref={introductionTarget} tabIndex={-1} className="scroll-mt-24">
                        <IntroductionQueue key={selectedTrip._id} trip={selectedTrip}
                          enabled={!!creation.data?.recruitment} onDecision={async () => {
                            await refreshTripsQuietly();
                            const updated = await api.getTrip(selectedTrip._id, true);
                            setSelectedTrip(prev => prev?._id === updated._id ? updated : prev);
                          }} />
                      </div>
                      <RecruitmentControls key={"controls-" + selectedTrip._id} trip={selectedTrip}
                        enabled={!!creation.data?.recruitment}
                        onChange={patch => setSelectedTrip(prev => prev?._id === selectedTrip._id ? { ...prev, ...patch } : prev)} />
                    </>
                  )}
                </section>
              )}
              {(!selectedTrip.fellowship || section === "itinerary") && <Suspense fallback={<ItinerarySkeleton />}>
              <ItineraryDisplay
                startAtJoinRequests={!selectedTrip.fellowship && openJoinQueue}
                onJoinRequestsChanged={refreshTripsQuietly}
                data={selectedTrip.tripDetails}
                tripId={selectedTrip._id}
                tripRevision={selectedTrip.rev}
                fellowshipTrip={Boolean(selectedTrip.fellowship)}
                status={selectedTrip.status || "planned"}
                version={selectedTrip.version}
                hasEdited={selectedTrip.hasEdited}
                shareId={selectedTrip.shareId}
                onShareIdChange={handleShareIdChange}
                publication={{
                  visibility: selectedTrip.visibility ?? "private",
                  publishedAt: selectedTrip.publishedAt ?? null,
                  gallery: selectedTrip.gallery,
                  startDate: selectedTrip.startDate,
                  endDate: selectedTrip.endDate,
                  destination: selectedTrip.generationMeta?.request?.destination,
                  durationDays: selectedTrip.tripDetails?.duration_days,
                  moderation: selectedTrip.moderation,
                }}
                onPublicationChange={handlePublicationChange}
                role={access.role ?? undefined}
                members={selectedTrip.members}
                currentUserId={user?._id}
                onStatusChange={access.isOwner ? handleStatusChange : undefined}
                onSave={access.canEdit ? handleSaveTrip : undefined}
                canRate={access.isOwner && !selectedTrip.fellowship}
                isSaving={isSaving}
                onTripUpdated={handleTripUpdated}
                feedback={selectedTrip.feedback}
                generationMeta={selectedTrip.generationMeta}
                expenses={selectedTrip.expenses}
                participants={selectedTrip.participants}
                finance={selectedTrip.finance}
                customRoutes={selectedTrip.customRoutes}
                startDate={selectedTrip.startDate}
                endDate={selectedTrip.endDate}
                onFeedbackSubmitted={handleFeedbackSubmitted}
                onBackToList={selectedTrip.fellowship ? undefined : () => setSelectedTrip(null)}
                onNewPlan={() => navigate(selectedTrip.fellowship ? `/fellowships/${selectedTrip._id}/plan` : "/plan")}
              />
              </Suspense>}
              {section === "overview" && selectedTrip.status === "completed" &&
                !selectedTrip.cancelledAt &&
                selectedTrip.workspace !== "agency" && (
                  <Suspense fallback={null}>
                    <JourneyConfirmationCard
                      key={selectedTrip._id}
                      tripId={selectedTrip._id}
                      isOwner={access.isOwner}
                      isFellowship={!!selectedTrip.fellowship}
                      canCreate={!!creation.data?.enabled}
                    />
                  </Suspense>
                )}
              {!selectedTrip.fellowship &&
                selectedTrip.workspace !== "agency" &&
                access.isOwner &&
                creation.data?.recruitment &&
                (selectedTrip.status === "draft" || selectedTrip.status === "planned") && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-border bg-card p-4 text-sm">
                    <p className="text-muted-foreground">
                      Want to find a few fellow travellers for this private plan without publishing the itinerary?
                    </p>
                    <Button variant="outline" size="sm" onClick={() => setRecruitDialogOpen(true)}>
                      Invite travel partners
                    </Button>
                  </div>
                )}
              {recruitDialogOpen && !selectedTrip.fellowship && access.isOwner && (
                <Suspense fallback={null}>
                  <PrivatePlanRecruitmentDialog
                    open={recruitDialogOpen}
                    onOpenChange={setRecruitDialogOpen}
                    trip={selectedTrip}
                    capacityLimit={creation.data?.capacityLimit ?? 8}
                    recruitmentEnabled={Boolean(creation.data?.recruitment)}
                    onEnabled={handleTripUpdated}
                  />
                </Suspense>
              )}
            </div>
            )}
          </div>
        ) : (
          /* ALL TRIPS LIBRARY (GRID & LIST) VIEW */
          <Journeys canStart={creation.showCreation} trips={trips} userId={journeysEnabled ? user?._id : undefined} open={(trip, queue) => {
            if (!trip.fellowship) return handleSelectTrip(trip, queue);
            navigate(workspaceLink(trip._id, trip.status === "ongoing" && !queue ? "itinerary" : "overview"), {state:{reviewRequests:queue}});
          }}>
            {!journeysEnabled && creation.showCreation && (
              <div className="mx-auto mb-5 max-w-6xl">
                <Button asChild><Link to="/fellowships/new">Start a fellowship</Link></Button>
              </div>
            )}
            {!journeysEnabled && tripsWithRequests.length > 0 ? (
              <section aria-labelledby="pending-join-requests" className="mx-auto mb-5 max-w-6xl space-y-2 rounded-2xl border bg-card p-4">
                <h2 id="pending-join-requests" className="text-sm font-semibold">Pending join requests</h2>
                <ul className="flex flex-wrap gap-2">
                  {tripsWithRequests.map((trip) => (
                    <li key={trip._id}>
                      <Button variant="outline" size="sm" className="h-auto min-h-9 whitespace-normal text-left" onClick={() => void handleSelectTrip(trip, true)}>
                        {trip.title || trip.tripDetails?.trip_title || "Untitled trip"}
                        {" · "}
                        {trip.pendingJoinRequests} pending
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <MyTripsView
              heading={journeysEnabled ? "Manage trips" : undefined}
              trips={trips}
              deletedTrips={deletedTrips}
              onSelectTrip={handleSelectTrip}
              onDuplicateTrip={handleDuplicateTrip}
              onDeleteTrip={handleDeleteTrip}
              onRestoreTrip={handleRestoreTrip}
              onPurgeTrip={handlePurgeTrip}
              onNewPlan={() => navigate("/plan")}
              canDuplicateTrip={(trip) => !trip.isIdeaDraft && trip.workspace !== "agency"}
              canDeleteTrip={(trip) => !trip.isIdeaDraft}
              travelPageHandle={user?.handle}
            />
          </Journeys>
        )}
      </main>
    </div>
  );
};

export default function DashboardRoute() {
  const workspaceId = new URLSearchParams(useLocation().search).get("fellowship");
  return <Dashboard key={workspaceId} workspaceId={workspaceId} />;
}
