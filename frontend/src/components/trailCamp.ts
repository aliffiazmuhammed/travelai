import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { camp, easeBetween, walkerPose, walkers } from "@/lib/trailStory";
import type { TrailPalette, trailLights } from "./trailPalette";

type TrailLight = (typeof trailLights)[keyof typeof trailLights];

// Small solid shapes share draw calls and the island's lighting. The group
// is only allocated for the homepage, never for compact illustrations.
export function createTrailCamp(island: T.Mesh, palette: () => TrailPalette) {
  const material = new T.MeshStandardMaterial({
    flatShading: true,
    roughness: 1,
  });
  const boxes = new T.InstancedMesh(
    new RoundedBoxGeometry(1, 1, 1, 1, 0.2),
    material,
    walkers.length * 20 + 3,
  );
  const rocks = new T.InstancedMesh(
    new T.DodecahedronGeometry(1),
    material,
    10,
  );
  const flames = new T.InstancedMesh(
    new T.ConeGeometry(1, 1, 6),
    new T.MeshBasicMaterial(),
    4,
  );
  const glow = new T.PointLight(0xf08a5d, 0, 1.65, 2);
  glow.position.set(camp.x, 0.34, camp.z);
  island.add(boxes, rocks, flames, glow);
  boxes.castShadow = boxes.receiveShadow = true;
  for (const mesh of [boxes, flames]) {
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // Walkers move outside the first frame's bounding sphere.
    mesh.frustumCulled = false;
  }
  const root = new T.Object3D();
  const part = new T.Object3D();
  const matrix = new T.Matrix4();
  const color = new T.Color();
  function shape(
    mesh: T.InstancedMesh,
    i: number,
    tint: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    part.position.set(x, y, z);
    part.scale.set(w, h, d);
    part.rotation.set(rx, ry, rz);
    part.updateMatrix();
    mesh.setMatrixAt(i, matrix.multiplyMatrices(root.matrix, part.matrix));
    mesh.setColorAt(i, color.set(tint));
  }
  // The fire ring never moves; it is redrawn only when the theme changes.
  function recolor() {
    const p = palette();
    for (let i = 0; i < rocks.count; i++) {
      const angle = (i * Math.PI * 2) / rocks.count;
      shape(
        rocks,
        i,
        p.rocks[i % 2],
        camp.x + 0.235 * Math.cos(angle),
        0.043,
        camp.z + 0.235 * Math.sin(angle),
        0.08,
        0.058,
        0.07,
        0,
        angle,
      );
    }
    rocks.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
  }
  recolor();

  function pose(progress: number, light: TrailLight) {
    const p = palette();
    let index = 0;
    walkers.forEach((walker, i) => {
      const { x, z, turn, stride, scale } = walkerPose(walker, progress);
      if (!scale) return;
      root.position.set(x, 0.019 + Math.abs(stride) * 0.022, z);
      root.rotation.y = turn;
      root.scale.setScalar(scale);
      root.updateMatrix();
      const skin = p.skins[i];
      const hat = p.hats[i];
      const coat = p.coats[i];
      for (const side of [-1, 1]) {
        const swing = side * stride * 0.52;
        shape(
          boxes,
          index++,
          p.boots,
          side * 0.032,
          0.497,
          0.087,
          0.015,
          0.022,
          0.012,
        );
        shape(
          boxes,
          index++,
          p.trousers,
          side * 0.065,
          0.337,
          0.074,
          0.023,
          0.185,
          0.021,
        );
        shape(
          boxes,
          index++,
          p.hair,
          side * 0.07,
          0.505,
          -0.016,
          0.021,
          0.081,
          0.085,
        );
        shape(
          boxes,
          index++,
          p.legs,
          side * 0.052,
          0.13,
          swing * 0.094,
          0.078,
          0.21,
          0.082,
          -swing,
        );
        shape(
          boxes,
          index++,
          p.shoes,
          side * 0.052,
          0.036,
          swing * 0.19 + 0.02,
          0.09,
          0.07,
          0.137,
        );
        shape(
          boxes,
          index++,
          coat,
          side * 0.122,
          0.303,
          -swing * 0.075,
          0.066,
          0.17,
          0.077,
          swing,
        );
        shape(
          boxes,
          index++,
          skin,
          side * 0.122,
          0.212,
          -swing * 0.15,
          0.052,
          0.06,
          0.062,
        );
      }
      shape(boxes, index++, coat, 0, 0.316, 0, 0.19, 0.224, 0.144);
      shape(boxes, index++, skin, 0, 0.495, 0.016, 0.148, 0.15, 0.14);
      shape(boxes, index++, hat, 0, 0.565, 0.008, 0.18, 0.086, 0.164);
      shape(boxes, index++, hat, 0, 0.54, 0.112, 0.18, 0.024, 0.072);
      shape(boxes, index++, p.pack, 0, 0.325, -0.12, 0.15, 0.19, 0.113);
      shape(boxes, index++, p.bedroll, 0, 0.421, -0.13, 0.18, 0.064, 0.09);
    });
    boxes.count = index + 3;
    root.position.set(camp.x, 0, camp.z);
    root.rotation.y = 0;
    root.scale.setScalar(1);
    root.updateMatrix();
    const dusk = easeBetween(progress, 0.07, 0.46);
    glow.color.setHex(light.glow);
    glow.intensity = dusk * (0.46 + progress * 0.25) * light.fireBoost;
    for (let i = 0; i < 3; i++) {
      shape(
        boxes,
        index++,
        p.firewood,
        0,
        0.072 + i * 0.019,
        0,
        0.36,
        0.068,
        0.07,
        0,
        i * 1.1,
      );
      const height =
        (i === 1 ? 0.36 : 0.24) + 0.046 * Math.sin(49 * progress + i * 2);
      shape(
        flames,
        i,
        p.flame,
        (i - 1) * 0.076,
        0.104 + height / 2,
        0,
        0.083,
        height,
        0.083,
        0,
        i,
        (1 - i) * 0.21,
      );
    }
    shape(flames, 3, p.flameCore, 0, 0.222, 0.061, 0.092, 0.245, 0.093);
    for (const mesh of [boxes, flames]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  function dispose() {
    for (const mesh of [boxes, rocks, flames]) {
      mesh.dispose();
      mesh.geometry.dispose();
    }
    material.dispose();
    flames.material.dispose();
    glow.dispose();
  }
  return { pose, recolor, dispose };
}
