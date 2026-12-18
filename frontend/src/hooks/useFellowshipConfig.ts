import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";

export function useFellowshipConfig() {
  return useQuery({
    queryKey: ["fellowship-creation"],
    queryFn: () => api.fellowshipConfig(),
    retry: false,
    staleTime: 30_000,
  });
}
