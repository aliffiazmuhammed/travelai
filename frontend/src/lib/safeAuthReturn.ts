export function safeAuthReturn(path: unknown): string {
  return typeof path === "string" && /^\/(?![\\/])/.test(path) && !/[\\\s]/.test(path)
    ? path : "/dashboard";
}
