import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";

export function useFellowshipConfig() {
  const query = useQuery({
    queryKey: ["fellowship-creation"],
    queryFn: () => api.fellowshipConfig(),
    retry: false,
    staleTime: 30_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: "always",
  });
  // Direct routes use the capability flags even when the old navigation is active.
  const promote = !query.isError && !query.isPaused && query.data?.navigation === true;
  return {
    ...query,
    promote,
    showDiscovery: promote && !!query.data?.recruitment,
    showCreation: promote && !!query.data?.enabled,
  };
}
