import { useQuery } from "@tanstack/react-query";
import { api } from "@/services/api";

export function useTravelStyle(userId?: string, enabled = true) {
  return useQuery({
    queryKey: ["travel-style", userId],
    queryFn: () => api.getTravelStyle(),
    enabled: !!userId && enabled,
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}
