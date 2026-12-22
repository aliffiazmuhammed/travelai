import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";
import { partnerAccess } from "@/lib/partnerAccess";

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
    retry: () => void query.refetch(),
    checking: query.isFetching,
    entryLabel: status === "open" ? "Apply to join" : "Agency access",
  };
}
