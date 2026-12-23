import type { TripPoll } from "@/types/trip";

type Poll = Pick<TripPoll, "_id" | "closedAt" | "deletedAt" | "votes">;

export function groupDecisions<T extends Poll>(
  polls: T[],
  confirmed: string[],
  userId: string,
  canVote: boolean,
) {
  const waiting: T[] = [];
  const voted: T[] = [];
  const closed: T[] = [];
  for (const poll of polls) {
    if (poll.deletedAt || confirmed.includes(poll._id)) continue;
    if (poll.closedAt) closed.push(poll);
    else if (canVote && !poll.votes.some((vote) => vote.userId === userId))
      waiting.push(poll);
    else voted.push(poll);
  }
  return {
    ordered: [...waiting, ...voted, ...closed],
    pending: waiting.length,
    open: waiting.length + voted.length,
  };
}

const date = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function travelRange(value: string) {
  const [start, end] = value.split(" to ");
  if (
    !start ||
    !end ||
    ![start, end].every(
      (part) =>
        /^\d{4}-\d{2}-\d{2}$/.test(part) && Number.isFinite(Date.parse(part)),
    )
  )
    return value;
  return start === end
    ? date.format(Date.parse(start))
    : date.format(Date.parse(start)) + " – " + date.format(Date.parse(end));
}
