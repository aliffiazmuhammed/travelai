export function travellerLinks(signedIn: boolean, discovery: boolean, creation: boolean) {
  return [
    ...(discovery ? [{ label: "Travel partners", path: "/fellowships" }] : []),
    ...(signedIn ? [
      { label: "My journeys", path: "/dashboard" },
      { label: "Messages", path: "/dashboard?journey=messages" },
    ] : []),
    ...(creation ? [{ label: "Start a fellowship", path: "/fellowships/new" }] : []),
  ];
}

export function activeDestination(path: string, location: { pathname: string; search: string }) {
  if (location.pathname === "/dashboard") {
    const messages = new URLSearchParams(location.search).get("journey") === "messages";
    return path === (messages ? "/dashboard?journey=messages" : "/dashboard");
  }
  if (location.pathname === "/fellowships/new") return path === location.pathname;
  return path !== "/" && !path.includes("#") && location.pathname.startsWith(path);
}
