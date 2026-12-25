import * as T from "three";

/*
 * The trail diorama's colours, drawn from the brand: Forest #173F35, Trail
 * Coral #E87656, Lichen #EFF2E8 and Soft Sage #9DBCB4, with muted earth and
 * amber as supporting tones. Geometry and the scroll story never read colour
 * from anywhere else, so a re-skin is a change to this file only.
 *
 * "day" follows the light theme. "dusk" follows the dark theme: the same
 * scene under evening light, where the campfire carries more of the mood.
 */
export type TrailMood = "day" | "dusk";

const DAY = {
  // Island crust, top to bottom, and the meadow surface.
  topsoil: "#93a873",
  strata: ["#9a7b62", "#86695a", "#6f5a4f", "#584a43", "#463c38"],
  meadow: "#a6b985",
  // Mountains, summit to foot.
  peak: ["#fbfcf8", "#e4ece7", "#7f8b87", "#56685f"],
  path: "#e6d6ae",
  river: "#7fb0a7",
  waterfall: ["#d6ebe5", "#92c3b9"],
  shrub: "#8ea06a",
  bloom: "#ec9a80",
  trunk: "#6b4a36",
  trees: ["#173f35", "#245446", "#3c6e5a", "#2e5e4e"],
  // Tent canvas: front, side, ridge highlight and back, then the door.
  tent: ["#e87656", "#ee8a6c", "#f3a88f", "#d9654a"],
  tentDoor: "#4a2c25",
  // Static figures on compact illustrations.
  figureCoats: ["#e87656", "#e3b15b", "#3c6e5a"],
  figureLegs: "#1f3530",
  figureSkin: "#a7673f",
  figureHat: "#34302a",
  figurePack: "#173f35",
  // Homepage walkers, in story order.
  coats: ["#e87656", "#e3b15b", "#7fafa6", "#2e5e4e"],
  skins: ["#ae663c", "#7e482e", "#edb078", "#bf7c55"],
  hats: ["#173f35", "#8a3d2c", "#2e4a44", "#e3b15b"],
  boots: "#302824",
  trousers: "#2b4551",
  hair: "#473129",
  legs: "#253e45",
  shoes: "#362d28",
  pack: "#22444b",
  bedroll: "#c18a4d",
  rocks: ["#7a7267", "#56524b"],
  firewood: "#693924",
  flame: "#ee7a4e",
  flameCore: "#f6d27a",
};

export type TrailPalette = typeof DAY;

// Colours that emit or hold firelight keep their warmth at dusk.
const WARM: ReadonlySet<keyof TrailPalette> = new Set([
  "flame",
  "flameCore",
  "tent",
  "coats",
  "figureCoats",
  "bloom",
]);

const night = new T.Color("#17322b");
const scratch = new T.Color();

function toDusk(hex: string, warm: boolean) {
  scratch.set(hex);
  if (warm) return `#${scratch.multiplyScalar(0.9).getHexString()}`;
  return `#${scratch.lerp(night, 0.18).multiplyScalar(0.92).getHexString()}`;
}

const DUSK = Object.fromEntries(
  Object.entries(DAY).map(([key, value]) => {
    const warm = WARM.has(key as keyof TrailPalette);
    return [
      key,
      Array.isArray(value)
        ? value.map((hex) => toDusk(hex, warm))
        : toDusk(value, warm),
    ];
  }),
) as TrailPalette;

export const trailPalettes: Record<TrailMood, TrailPalette> = {
  day: DAY,
  dusk: DUSK,
};

/** Light rig per mood. Intensities are the story's starting values. */
export const trailLights: Record<
  TrailMood,
  {
    sky: number;
    ground: number;
    skyIntensity: number;
    sun: number;
    sunIntensity: number;
    glow: number;
    fireBoost: number;
  }
> = {
  day: {
    sky: 0xf6faf2,
    ground: 0xdde5cf,
    skyIntensity: 1.65,
    sun: 0xfffaf0,
    sunIntensity: 2.45,
    glow: 0xf08a5d,
    fireBoost: 1,
  },
  dusk: {
    sky: 0xa8bccb,
    ground: 0x2a3d36,
    skyIntensity: 1.45,
    sun: 0xffd3b4,
    sunIntensity: 1.8,
    glow: 0xf3905f,
    fireBoost: 2.2,
  },
};

export function currentTrailMood(): TrailMood {
  return document.documentElement.classList.contains("dark") ? "dusk" : "day";
}

/** Calls back whenever the site theme flips between light and dark. */
export function watchTrailMood(onChange: (mood: TrailMood) => void) {
  let mood = currentTrailMood();
  const observer = new MutationObserver(() => {
    const next = currentTrailMood();
    if (next !== mood) onChange((mood = next));
  });
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => observer.disconnect();
}
