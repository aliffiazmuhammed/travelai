import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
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
  const [open, setOpen] = useState(false);
  const members = useQuery({
    queryKey: ["group-safety", id, userId],
    queryFn: () => api.getTripMembers(id, true),
    enabled: open, retry: false, staleTime: 0, gcTime: 0,
  });
  return <details className="rounded-xl border px-4 py-3 text-sm" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">Members and safety</summary>
    <p className="my-3 text-muted-foreground">Blocking stops new introductions. Both of you remain in shared groups and can still read the chat.</p>
    {members.isError ? <Button variant="outline" onClick={() => void members.refetch()}>Retry loading members</Button>
      : members.isPending ? <p role="status">Loading members…</p>
      : members.data.members.map(member => <div key={member.userId} className="flex flex-wrap items-center justify-between gap-2 border-t py-2">
        <span>{member.userId === userId ? "You" : member.label} · {member.role}</span>
        {member.userId !== userId && <SafetyActions target={{ kind: "member", id: member.userId, label: member.label || "this traveller" }} />}
      </div>)}
  </details>;
}
