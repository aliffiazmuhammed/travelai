export function safeAuthReturn(path: unknown): string {
  return typeof path === "string" &&
    /^\/(?![\\/])/.test(path) &&
    !/[\\\s]/.test(path)
    ? path
    : "/dashboard";
}

type ReturnLocation = { pathname?: unknown; search?: unknown; hash?: unknown };

export function authDestination(
  from: ReturnLocation | undefined,
  signingUp: boolean,
) {
  if (!from) return signingUp ? "/welcome" : "/dashboard";
  const path = safeAuthReturn(from.pathname);
  if (path !== from.pathname) return "/dashboard";
  const search =
    typeof from.search === "string" && from.search.startsWith("?")
      ? from.search
      : "";
  const hash =
    typeof from.hash === "string" && from.hash.startsWith("#") ? from.hash : "";
  return path + search + hash;
}
