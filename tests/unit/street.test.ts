import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { DriveController, OFFROAD_SPEED, ROAD_SPEED } from '../../src/game/camera/DriveController';
import { WalkController } from '../../src/game/camera/WalkController';

/** A flat world with a road along z = 100 ± 6 and a wall at x > 300. */
const world = {
  ground: () => 10,
  blocked: (x: number) => x > 300,
  onRoad: (_x: number, z: number) => Math.abs(z - 100) < 6,
};
const gas = { throttle: 1, steer: 0, brake: false };

describe('Driving', () => {
  it('reaches road speed on the road, crawls off it, and stops at a wall', () => {
    const d = new DriveController(world);
    d.start(50, 100, -Math.PI / 2); // facing +x along the road
    for (let k = 0; k < 120; k++) d.update(0.05, gas);
    expect(d.speed).toBeCloseTo(ROAD_SPEED, 1);
    expect(d.z).toBeCloseTo(100);
    expect(d.x).toBeGreaterThan(90);
    const off = new DriveController(world);
    off.start(50, 200, -Math.PI / 2);
    for (let k = 0; k < 120; k++) off.update(0.05, gas);
    expect(off.speed).toBeLessThanOrEqual(OFFROAD_SPEED + 0.01);
    // Into the wall: it never passes x = 300.
    for (let k = 0; k < 400; k++) d.update(0.05, gas);
    expect(d.x).toBeLessThan(300);
    expect(Math.abs(d.speed)).toBeLessThan(ROAD_SPEED);
  });

  it('steers right with D, brakes and backs up with S', () => {
    const d = new DriveController(world);
    d.start(50, 100, 0); // facing −z (north)
    for (let k = 0; k < 40; k++) d.update(0.05, gas);
    for (let k = 0; k < 20; k++) d.update(0.05, { throttle: 1, steer: 1, brake: false });
    // Turning right from north heads east: x grows.
    expect(-Math.sin(d.yaw)).toBeGreaterThan(0.3);
    for (let k = 0; k < 200; k++) d.update(0.05, { throttle: -1, steer: 0, brake: false });
    expect(d.speed).toBeLessThan(0);
  });
});

describe('Third person', () => {
  it('puts the camera behind and above the walker, closer where a wall is in the way', () => {
    const w = new WalkController({ ground: () => 0, blocked: (_x: number, z: number) => z > 103 });
    w.start(50, 100, 0); // facing −z; behind is +z
    w.thirdPerson = true;
    const cam = new PerspectiveCamera();
    w.apply(cam);
    expect(cam.position.z).toBeGreaterThan(100);
    expect(cam.position.z).toBeLessThan(103); // pulled in before the wall
    expect(cam.position.y).toBeGreaterThan(w.y - 0.1);
    w.thirdPerson = false;
    w.apply(cam);
    expect(cam.position.z).toBeCloseTo(100);
  });
});
