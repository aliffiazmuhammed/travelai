// Normalise the story around the middle chapter, even when text wraps or
// a phone reserves the upper part of the viewport for the sticky landscape.
export function storyProgress(scroll: number, middle: number, end: number) {
  if (end <= 0) return 0;
  const pivot = Math.min(end * 0.8, Math.max(end * 0.2, middle));
  return scroll <= pivot
    ? 0.5 * Math.max(0, scroll / pivot)
    : 0.5 + 0.5 * Math.min(1, (scroll - pivot) / (end - pivot));
}

export function easeBetween(value: number, start: number, end: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export const camp = { x: 1.55, z: 1.32 };

// Each route ends at a distinct place around the fire. Reversing scroll
// retraces the same steps without a timer, state machine or autoplay.
export const walkers = [
  {
    start: 0,
    end: 0.44,
    from: [1.4, 2.36],
    via: [0.63, 1.75],
    to: [1.02, 1.31],
    coat: "#ff6a25",
  },
  {
    start: 0.51,
    end: 0.78,
    from: [1.13, 0],
    via: [1.48, 0.42],
    to: [1.53, 0.8],
    coat: "#ffcb34",
  },
  {
    start: 0.57,
    end: 0.9,
    from: [2.4, 0.25],
    via: [2.36, 0.9],
    to: [2.06, 1.31],
    coat: "#29babc",
  },
  {
    start: 0.66,
    end: 0.96,
    from: [1.42, 2.42],
    via: [1.38, 2.1],
    to: [1.56, 1.86],
    coat: "#d94a52",
  },
] as const;

export function walkerPose(walker: (typeof walkers)[number], progress: number) {
  const { start, end, from, via, to } = walker;
  const t = easeBetween(progress, start, end);
  const curve = (i: 0 | 1) =>
    (1 - t) ** 2 * from[i] + 2 * t * (1 - t) * via[i] + t * t * to[i];
  const x = curve(0),
    z = curve(1);
  const heading = (i: 0 | 1, target: number) =>
    (1 - t) * ((1 - t) * (via[i] - from[i]) + t * (to[i] - via[i])) +
    t * (target - curve(i));
  return {
    x,
    z,
    turn: Math.atan2(heading(0, camp.x), heading(1, camp.z)),
    stride: Math.sin(t * Math.PI * 6) * Math.sin(t * Math.PI),
    scale: start === 0 ? 1 : easeBetween(progress, start, start + 0.045),
  };
}
