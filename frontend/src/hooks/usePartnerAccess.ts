import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";
import { partnerAccess } from "@/lib/partnerAccess";
import { accessFailureOf } from "@/lib/asyncError";

export function usePartnerAccess() {
  const query = useQuery({
    queryKey: ["partner-health"],
    queryFn: () => api.getHealth(),
    retry: false,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });
  const health = query.isError || query.isPaused ? undefined : query.data;
  const status = query.isPending && !query.isPaused ? "loading" : partnerAccess(health);
  return {
    status,
    workspace: health?.agency?.enabled === true,
    // Only a request that never got an answer is a connection problem. A
    // refusal or an answer without access flags is not the network's fault.
    offline: query.isPaused || (query.isError && accessFailureOf(query.error) === "offline"),
    retry: () => void query.refetch(),
    checking: query.isFetching,
    entryLabel: status === "open" ? "Apply to join" : "Agency access",
  };
}
