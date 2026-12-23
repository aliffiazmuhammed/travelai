const discover = { label: "Discover", path: "/fellowships" };
const journeys = { label: "My journeys", path: "/dashboard" };
const messages = { label: "Messages", path: "/dashboard?journey=messages" };
const start = { label: "Start a fellowship", path: "/fellowships/new" };
const profile = { label: "Profile", path: "/profile" };
const plan = { label: "Plan privately", path: "/plan" };

export function travellerLinks(
  signedIn: boolean,
  discovery: boolean,
  creation: boolean,
  messaging = true,
) {
  return [
    ...(discovery ? [discover] : []),
    ...(signedIn ? [journeys] : []),
    ...(signedIn && messaging ? [messages] : []),
    ...(creation ? [start] : []),
  ];
}

export function mobileLinks(
  signedIn: boolean,
  creation: boolean,
  messaging: boolean,
) {
  return [
    discover,
    ...(signedIn ? [{ ...journeys, label: "Journeys" }] : []),
    ...(creation ? [{ ...start, label: "Start" }] : []),
    ...(signedIn && messaging ? [messages] : []),
    signedIn ? profile : { ...plan, label: "Plan" },
  ];
}

export function activeDestination(
  path: string,
  location: { pathname: string; search: string },
) {
  const pathname = location.pathname.replace(/\/+$/, "") || "/";
  if (pathname === "/settings") return path === profile.path;
  if (pathname === journeys.path) {
    const inMessages =
      new URLSearchParams(location.search).get("journey") === "messages";
    return path === (inMessages ? messages.path : journeys.path);
  }
  if (/^\/fellowships\/[^/]+\/chat$/.test(pathname))
    return path === messages.path;
  if (/^\/fellowships\/[^/]+\/(plan|edit)$/.test(pathname))
    return path === journeys.path;
  if (pathname === start.path) return path === start.path;
  return (
    path === pathname ||
    (path === discover.path && pathname.startsWith("/fellowships/"))
  );
}
