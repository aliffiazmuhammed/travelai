export const workspaceSections = [
  "overview",
  "chat",
  "itinerary",
  "expenses",
] as const;
export type WorkspaceSection = (typeof workspaceSections)[number];

export function workspaceLink(id: string, section: WorkspaceSection) {
  if (section === "chat")
    return "/fellowships/" + encodeURIComponent(id) + "/chat";
  return "/dashboard?" + new URLSearchParams({ fellowship: id, view: section });
}

export function dashboardSection(search: string) {
  const params = new URLSearchParams(search);
  const view = params.get("view");
  return params.get("fellowship") &&
    (view === "itinerary" || view === "expenses")
    ? view
    : "overview";
}
