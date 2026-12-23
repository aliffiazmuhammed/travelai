import { useNavigate } from "react-router-dom";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { avatarSrc, initialsFor } from "@/lib/avatar";
import { Flag, ShieldBan } from "lucide-react";
import { toast } from "sonner";
import { ReportDialog } from "@/components/gallery/ReportDialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/services/api";

type Target = { id: string; label: string } & (
  | { kind: "host"; handle: string }
  | { kind: "request"; tripId: string; requestId: string }
  | { kind: "member" }
);

export function SafetyActions({ target }: { target: Target }) {
  const client = useQueryClient();
  const [dialog, setDialog] = useState<"report" | "block" | null>(null);
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const close = () => setDialog(null);
  const refresh = () => {
    for (const key of ["fellowships", "invitation", "host-introductions", "introduction"]) {
      void client.invalidateQueries({ queryKey: [key] });
    }
  };
  async function block() {
    setBusy(true);
    try {
      if (target.kind === "host") await api.blockHost(target.id, target.handle);
      else if (target.kind === "request") await api.blockJoinRequester(target.tripId, target.requestId, true);
      else await api.blockUser(target.id);
      setBlocked(true);
      close();
      toast.success("Traveller blocked. Manage blocked travellers in your profile.");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not block this traveller.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="flex flex-wrap gap-2 text-muted-foreground">
    <Button size="sm" variant="ghost" onClick={() => setDialog("report")}>
      <Flag className="mr-2 size-4" aria-hidden="true" />
      {target.kind === "host" ? "Report invitation" : target.kind === "request" ? "Report introduction" : "Report traveller"}
    </Button>
    <Button size="sm" variant="ghost" disabled={blocked} onClick={() => setDialog("block")}>
      <ShieldBan className="mr-2 size-4" aria-hidden="true" />
      {blocked ? "Blocked" : target.kind === "host" ? "Block host" : "Block traveller"}
    </Button>
    <ReportDialog open={dialog === "report"} onClose={close} fellowship
      targetType={target.kind === "host" ? "trip" : "profile"} targetId={target.id}
      targetLabel={target.label} requestId={target.kind === "request" ? target.requestId : undefined}
      onReported={hidden => { if (hidden) refresh(); }} />
    <Dialog open={dialog === "block"} onOpenChange={open => { if (!open && !busy) close(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Block {target.label}?</DialogTitle>
          <DialogDescription>
            You won’t see each other’s invitations while signed in. Pending introductions between you
            will close. Blocking does not remove either of you from shared groups. You can still see
            each other’s messages there. Public invitations remain visible when signed out.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-3">
          <Button variant="outline" disabled={busy} onClick={close}>Cancel</Button>
          <Button variant="destructive" disabled={busy} onClick={() => void block()}>{busy ? "Blocking…" : "Confirm block"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  </div>;
}

export function GroupSafety({ id, userId }: { id: string; userId: string }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const leaving = target?.id === userId;
  const members = useQuery({
    queryKey: ["group-safety", id, userId],
    queryFn: () => api.getTripMembers(id, true),
    retry: false, staleTime: 0, gcTime: 0, refetchInterval: 30_000,
  });
  const host = members.data?.members.some(row => row.userId === userId && row.role === "owner");
  async function confirmDeparture() {
    if (!target || busy) return;
    setBusy(true);
    try {
      if (leaving) await api.leaveTrip(id, true);
      else await api.removeMember(id, target.id, true);
      setTarget(null);
      if (leaving) navigate("/dashboard", { replace: true });
      for (const queryKey of [["fellowships"], ["invitation", id], ["chat-membership", userId, id], ["group-safety", id]]) {
        void client.invalidateQueries({ queryKey });
      }
      toast.success(leaving ? "You left the fellowship." : "Traveller removed.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the group. Try again.");
      void members.refetch();
    } finally {
      setBusy(false);
    }
  }
  return <>
    {members.isSuccess && (
      <ul aria-label="Your fellowship" className="flex flex-wrap gap-2 py-2">
        {members.data.members.map(member => {
          const label = member.userId === userId ? "You" : member.label || "Traveller";
          return <li key={member.userId} className="flex max-w-full items-center gap-2 rounded-full bg-muted py-1 pl-1 pr-3 text-sm">
            <Avatar className="size-8">
              <AvatarImage src={avatarSrc(member.avatarUrl)} alt="" />
              <AvatarFallback className="bg-primary/10 text-xs font-bold">{initialsFor(member.label || label)}</AvatarFallback>
            </Avatar>
            <span className="truncate font-medium">{label}</span>
            {member.role === "owner" && <span className="text-xs text-muted-foreground">Host</span>}
          </li>;
        })}
      </ul>
    )}
    <details className="rounded-xl border px-4 py-3 text-sm">
    <summary className="cursor-pointer font-medium">Members and safety</summary>
    <p className="my-3 text-muted-foreground">Blocking stops new introductions. Both of you remain in shared groups and can still read the chat.</p>
    {members.isError ? <Button variant="outline" onClick={() => void members.refetch()}>Retry loading members</Button>
      : members.isPending ? <p role="status">Loading members…</p>
      : members.data.members.map(member => <div key={member.userId} className="flex flex-wrap items-center justify-between gap-2 border-t py-2">
        <span>{member.userId === userId ? "You" : member.label} · {member.role}</span>
        {member.userId !== userId && <SafetyActions target={{ kind: "member", id: member.userId, label: member.label || "this traveller" }} />}
        {member.role !== "owner" && (member.userId === userId || host) &&
          <Button size="sm" variant="outline" onClick={() => setTarget({ id: member.userId, name: member.label || "this traveller" })}>
            {member.userId === userId ? "Leave fellowship" : "Remove traveller"}
          </Button>}
      </div>)}
    {host && <p className="mt-3">As host, you stay with the group. Close the invitation in My trips to stop new introductions. Ownership transfer is unavailable.</p>}
    {target && <Dialog open onOpenChange={value => { if (!value && !busy) setTarget(null); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{leaving ? "Leave this fellowship?" : "Remove " + target.name + " from this fellowship?"}</DialogTitle>
          <DialogDescription>
            {leaving ? "You will lose" : "This traveller will lose"} access to the private trip and group chat.
            Previously seen messages may still be saved. Check any outstanding balances first.
            Expense records stay in the trip and unpaid balances are not settled automatically.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={() => setTarget(null)}>Cancel</Button>
          <Button variant="destructive" disabled={busy} onClick={() => void confirmDeparture()}>
            {leaving ? "Confirm leave" : "Confirm removal"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>}
    </details>
  </>;
}
