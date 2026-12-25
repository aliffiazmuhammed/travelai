import * as T from "three";
import { camp, easeBetween, storyProgress } from "@/lib/trailStory";
import { createTrailCamp } from "./trailCamp";
import {
  currentTrailMood,
  trailLights,
  trailPalettes,
  watchTrailMood,
  type TrailPalette,
} from "./trailPalette";

type Point = [number, number, number];

// A seeded, single-mesh diorama. All coordinates are local to the island.
function landscape(compact: boolean, p: TrailPalette) {
  let seed = 312;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const positions: number[] = [],
    colors: number[] = [];
  const color = new T.Color();
  function face(a: Point, b: Point, c: Point, tint: string, variation = 0.11) {
    positions.push(...a, ...b, ...c);
    color.set(tint).multiplyScalar(1 - random() * variation);
    for (let i = 0; i < 3; i++) colors.push(color.r, color.g, color.b);
  }
  const angle = (i: number, n: number) => (i * Math.PI * 2) / n;
  function ring(
    x: number,
    y: number,
    z: number,
    radius: number,
    n: number,
    depth = 1,
  ) {
    return Array.from({ length: n }, (_, i): Point => [
      x + radius * Math.cos(angle(i, n)),
      y,
      z + radius * depth * Math.sin(angle(i, n)),
    ]);
  }
  function band(top: Point[], base: Point[], tint: string) {
    top.forEach((point, i) => {
      const j = (i + 1) % top.length;
      face(point, top[j], base[i], tint);
      face(top[j], base[j], base[i], tint);
    });
  }
  function cone(
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    tint: string,
    n = 7,
  ) {
    const base = ring(x, y, z, r, n);
    base.forEach((point, i) => face(point, [x, y + h, z], base[(i + 1) % n], tint));
  }
  const edge = ring(0, 0, 0, 3, 48).map(([x, y, z]): Point => {
    const scale = 0.965 + random() * 0.07;
    return [x * scale, y, z * scale];
  });
  let previous = edge;
  for (const [depth, scale, tint] of [
    [0.13, 1, p.topsoil],
    [0.32, 0.99, p.strata[0]],
    [0.8, 0.94, p.strata[1]],
    [1.16, 0.8, p.strata[2]],
    [1.57, 0.57, p.strata[3]],
    [1.82, 0.13, p.strata[4]],
  ] as const) {
    const layer = edge.map(([x, , z]): Point => {
      const k = scale * (0.96 + random() * 0.08);
      return [x * k, -depth * (0.8 + random() * 0.35), z * k];
    });
    band(previous, layer, tint);
    previous = layer;
  }
  edge.forEach((point, i) =>
    face(point, [0, 0, 0], edge[(i + 1) % edge.length], p.meadow, 0.05),
  );

  function peak(x: number, z: number, r: number, h: number) {
    const n = 13;
    let last = ring(x + 0.16, h, z, 0, n);
    for (const [level, width, tint] of [
      [0.79, 0.23, p.peak[0]],
      [0.61, 0.39, p.peak[1]],
      [0.22, 0.81, p.peak[2]],
      [0, 1, p.peak[3]],
    ] as const) {
      const next = ring(x + 0.16 * level, h * level, z, r * width, n, 0.89).map(
        ([a, b, c], i): Point => [
          a + random() * 0.14,
          b * (1 + (i % 2 ? -0.16 : 0.09) * random()),
          c + random() * 0.1,
        ],
      );
      band(last, next, tint);
      last = next;
    }
  }
  peak(-1.46, -1.13, 1.04, 1.75);
  peak(1.32, -1.13, 1.18, 2.12);
  peak(-0.22, -1.26, 1.52, 2.97);

  const river = (z: number) => -0.59 + 0.47 * Math.sin(2.4 * z + 0.4);
  const trail = (z: number) => 1.13 + 0.35 * Math.sin(z * 3);
  function ribbon(
    center: (z: number) => number,
    width: number,
    tint: string,
    end: number,
  ) {
    let prev: Point[] = [];
    for (let i = 0; i <= 64; i++) {
      const z = -0.6 + ((end + 0.6) * i) / 64;
      const w = width * (1 + 0.22 * Math.sin(4 * z));
      const row: Point[] = [-1, 1].map((side) => [
        center(z) + side * w,
        0.014,
        z,
      ]);
      if (prev.length) {
        face(prev[0], row[0], row[1], tint, 0.06);
        face(prev[0], row[1], prev[1], tint, 0.06);
      }
      prev = row;
    }
    return prev;
  }
  ribbon(trail, 0.105, p.path, 2.48);
  const lip = ribbon(river, 0.31, p.river, 3.03);
  for (let i = 0; i < 12; i++) {
    const x = lip[0][0] + i * 0.043;
    const bottom = -1.33 - random() * 0.51;
    const tint = i % 3 === 0 ? p.waterfall[0] : p.waterfall[1];
    face([x, 0.016, 3.03], [x, bottom, 3.16], [x + 0.044, 0.016, 3.03], tint);
    face(
      [x + 0.044, 0.016, 3.03],
      [x, bottom, 3.16],
      [x + 0.044, bottom, 3.16],
      tint,
    );
  }
  for (let i = 0; i < 205; i++) {
    const x = random() * 5.7 - 2.85,
      z = random() * 4.2 - 1.65;
    if (!compact && x > 0.62 && z > 0) continue;
    if (
      Math.hypot(x, z) > 2.78 ||
      Math.abs(x - river(z)) < 0.52 ||
      Math.abs(x - trail(z)) < 0.32
    )
      continue;
    const h = 0.35 + random() * 0.67;
    if (
      z > 1.36 ||
      (z > 0.35 && x > -0.15) ||
      (x < -0.5 && z > 0.6 && x > -2.1)
    ) {
      cone(
        x,
        0,
        z,
        0.035 + random() * 0.085,
        0.06 + random() * 0.11,
        i % 4 ? p.shrub : p.bloom,
        5,
      );
      continue;
    }
    cone(x, 0, z, 0.053, h * 0.65, p.trunk);
    const green = p.trees[i % 4];
    for (let j = 0; j < 3; j++)
      cone(
        x,
        h * (0.15 + 0.21 * j),
        z,
        h * (0.26 - 0.047 * j),
        h * 0.47,
        green,
      );
  }
  function tent(x: number, z: number, s: number) {
    const top: Point = [x, 0.67 * s, z],
      back: Point = [x, 0.67 * s, z - 0.94 * s];
    for (const sign of [-1, 1]) {
      const a: Point = [x + sign * 0.61 * s, 0, z],
        b: Point = [a[0], 0, back[2]];
      face(top, a, b, p.tent[0]);
      face(top, b, back, p.tent[1]);
      face(top, [x, 0, z], a, p.tent[2]);
      face(back, b, [x, 0, b[2]], p.tent[3]);
    }
    face(
      [x, 0.53 * s, z + 0.012],
      [x - 0.29 * s, 0, z + 0.012],
      [x + 0.29 * s, 0, z + 0.012],
      p.tentDoor,
    );
  }
  tent(-1.52, 1.59, 0.92);
  tent(-2.13, 0.83, 0.56);
  // Compact illustrations keep the original static figures.
  for (const [i, tint] of (compact ? p.figureCoats : []).entries()) {
    const z = 1.07 + i * 0.45,
      x = trail(z);
    for (const side of [-1, 1])
      cone(x + 0.043 * side, 0, z + 0.03 * side, 0.046, 0.25, p.figureLegs);
    band(ring(x, 0.32, z, 0.081, 7), ring(x, 0.15, z, 0.085, 7), tint);
    cone(x, 0.31, z, 0.089, 0.13, p.figureSkin);
    cone(x, 0.38, z, 0.104, 0.065, p.figureHat);
    cone(x, 0.13, z + 0.077, 0.093, 0.25, p.figurePack);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function mountTrail(
  canvas: HTMLCanvasElement,
  track: HTMLElement,
  compact = false,
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-3.6, 3.6, 3.6, -3.6, 0.1, 60);
  let mood = currentTrailMood();
  let palette = trailPalettes[mood];
  let light = trailLights[mood];
  const island = new T.Mesh(
    landscape(compact, palette),
    new T.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      side: T.DoubleSide,
      roughness: 1,
    }),
  );
  const sky = new T.HemisphereLight(
    light.sky,
    light.ground,
    light.skyIntensity,
  );
  scene.add(island, sky);
  const gathering = compact ? null : createTrailCamp(island, () => palette);
  const middle = track.querySelector("#why");
  const focus = new T.Vector3();
  const sun = new T.DirectionalLight(light.sun, light.sunIntensity);
  sun.position.set(-4, 8, 4);
  scene.add(sun);
  renderer.shadowMap.enabled = true;
  sun.castShadow = true;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.018;
  sun.shadow.mapSize.set(1024, 1024);
  island.castShadow = island.receiveShadow = true;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let staticFrame = false;
  function render() {
    frame = 0;
    const bounds = canvas.getBoundingClientRect();
    if (
      bounds.bottom < 0 ||
      bounds.top > innerHeight ||
      (motion.matches && staticFrame)
    )
      return;
    staticFrame = motion.matches;
    if (gathering && middle) {
      const rect = track.getBoundingClientRect();
      const chapter = middle.getBoundingClientRect();
      const topInset =
        parseFloat(getComputedStyle(middle).scrollMarginTop) || 0;
      // The chapter's native anchor position already includes its scroll margin.
      const pivot = chapter.top - rect.top - topInset;
      const progress = motion.matches
        ? 1
        : storyProgress(-rect.top, pivot, rect.height - innerHeight);
      const close = motion.matches ? 0 : easeBetween(progress, 0, 0.5);
      const together = easeBetween(progress, 0.5, 1);
      gathering.pose(progress, light);
      island.rotation.y = -0.23 - close * (0.37 + together * 0.79);
      focus
        .set(camp.x * close, 0.42 - close * 0.22, camp.z * close)
        .applyQuaternion(island.quaternion);
      camera.zoom = 1 + close * (1.52 + together * 0.58);
      camera.updateProjectionMatrix();
      camera.position.set(
        focus.x,
        focus.y + 5.38 + close * (1.8 + together * 3),
        focus.z + 11,
      );
      camera.lookAt(focus);
      sky.intensity = light.skyIntensity * (1 - close * 0.47);
      sun.intensity = light.sunIntensity * (1 - close * 0.74);
      canvas.parentElement?.style.setProperty("--trail-close", String(close));
    } else {
      const progress = motion.matches
        ? 0
        : T.MathUtils.clamp(window.scrollY / 1500, 0, 1);
      island.rotation.y = -0.23 + progress * Math.PI * 2;
      camera.position.set(0, 5.8 + Math.sin(progress * Math.PI) * 5, 11);
      camera.lookAt(0, 0.42, 0);
    }
    renderer.render(scene, camera);
  }
  function schedule() {
    if (!frame && !(motion.matches && staticFrame)) {
      frame = requestAnimationFrame(render);
    }
  }
  function motionChanged() {
    staticFrame = false;
    schedule();
  }
  const resize = new ResizeObserver(() => {
    staticFrame = false;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    schedule();
  });
  // The site theme can flip while the page is open: rebuild the baked vertex
  // colours and swap the light rig, keeping the camera and story where they are.
  const stopWatching = watchTrailMood((next) => {
    mood = next;
    palette = trailPalettes[mood];
    light = trailLights[mood];
    const previous = island.geometry;
    island.geometry = landscape(compact, palette);
    previous.dispose();
    sky.color.setHex(light.sky);
    sky.groundColor.setHex(light.ground);
    sky.intensity = light.skyIntensity;
    sun.color.setHex(light.sun);
    sun.intensity = light.sunIntensity;
    gathering?.recolor();
    staticFrame = false;
    schedule();
  });
  resize.observe(canvas);
  if (middle) resize.observe(track);
  window.addEventListener("scroll", schedule, { passive: true });
  motion.addEventListener("change", motionChanged);
  return () => {
    cancelAnimationFrame(frame);
    stopWatching();
    resize.disconnect();
    window.removeEventListener("scroll", schedule);
    motion.removeEventListener("change", motionChanged);
    gathering?.dispose();
    island.geometry.dispose();
    island.material.dispose();
    sun.shadow.dispose();
    renderer.dispose();
  };
}
