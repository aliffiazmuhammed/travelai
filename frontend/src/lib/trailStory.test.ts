import { test } from "node:test";
import assert from "node:assert/strict";
import { camp, storyProgress, walkerPose, walkers } from "./trailStory.js";

test("the story centres the solo chapter and clamps overscroll", () => {
  assert.equal(storyProgress(-64, 640, 1200), 0);
  assert.equal(storyProgress(640, 640, 1200), 0.5);
  assert.equal(storyProgress(1400, 640, 1200), 1);
  assert.equal(storyProgress(0, 0, 0), 0);
});

test("one traveller reaches camp before the others join", () => {
  const visible = (t: number) =>
    walkers.filter((walker) => walkerPose(walker, t).scale > 0).length;
  assert.deepEqual([0, 0.5, 0.55, 0.61, 1].map(visible), [1, 1, 2, 3, 4]);
  for (const walker of walkers) {
    const pose = walkerPose(walker, 1);
    assert.equal(pose.scale, 1);
    assert.ok(Math.abs(pose.stride) < 0.001);
    assert.ok(Math.hypot(pose.x - camp.x, pose.z - camp.z) > 0.45);
    assert.equal(pose.turn, Math.atan2(camp.x - pose.x, camp.z - pose.z));
  }
});

test("visible hikers stay on the island and clear of each other", () => {
  for (let frame = 0; frame <= 100; frame++) {
    const poses = walkers
      .map((walker) => walkerPose(walker, frame / 100))
      .filter((pose) => pose.scale > 0);
    poses.forEach(({ x, z }, index) => {
      assert.ok(Math.hypot(x, z) < 2.9);
      assert.ok(Math.hypot(x - camp.x, z - camp.z) > 0.35);
      for (const other of poses.slice(index + 1))
        assert.ok(Math.hypot(x - other.x, z - other.z) > 0.3);
    });
  }
});
