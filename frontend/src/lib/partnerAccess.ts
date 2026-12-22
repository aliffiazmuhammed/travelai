export type PartnerHealth = { agency?: { enabled?: boolean }; platform?: { enabled?: boolean } };

export function partnerAccess(health?: PartnerHealth) {
  const workspace = health?.agency?.enabled;
  const intake = health?.platform?.enabled;
  if (workspace === false) return "disabled";
  if (workspace !== true || typeof intake !== "boolean") return "unavailable";
  return intake ? "open" : "invitation";
}
