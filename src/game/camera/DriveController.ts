import type { PerspectiveCamera } from 'three';
import { WORLD_SIZE } from '../core/config';
import { clamp, dampFactor } from '../../utils/math';

/** What the driver needs from the world. */
export interface DriveWorld {
  /** Height of the surface the wheels are on (road deck or terrain). */
  ground(x: number, z: number): number;
  /** A wall, a building, another car, water or the map edge. */
  blocked(x: number, z: number): boolean;
  /** On a road (full speed) rather than off it (crawling over grass). */
  onRoad(x: number, z: number): boolean;
}

export interface DriveInput {
  /** +1 gas, −1 brake / reverse. */
  throttle: number;
  /** +1 right, −1 left. */
  steer: number;
  /** Space: hand brake. */
  brake: boolean;
}

/** Top speeds (m/s): 70 km/h on the road, 25 off it, 18 backwards. */
export const ROAD_SPEED = 19.5;
export const OFFROAD_SPEED = 7;
const REVERSE_SPEED = 5;
const ACCEL = 6.5;
const BRAKE = 14;
const DRAG = 1.6;
/** Steering: radians per second at speed. */
const TURN = 1.35;
/** Half the car's length and width (m), for collisions. */
const HALF_L = 2.2;
const HALF_W = 0.9;

/**
 * Driving a car: W/S accelerate and brake (then reverse), A/D steer, Space
 * hand brake. Full speed on the roads, a crawl over grass; walls and water
 * stop it. The chase camera sits behind and above, swinging after the car.
 * Facing follows the city camera convention: forward is (−sin yaw, −cos yaw).
 */
export class DriveController {
  x = 0;
  z = 0;
  y = 0;
  yaw = 0;
  /** Times it has hit something (walls, buildings, other cars) at speed. */
  crashes = 0;
  /** Forward speed (m/s; negative backwards). */
  speed = 0;
  /** Nose up / down with the slope (radians). */
  pitch = 0;
  private camYaw = 0;
  private camX = 0;
  private camY = 0;
  private camZ = 0;
  private fresh = true;

  constructor(private readonly world: DriveWorld) {}

  start(x: number, z: number, yaw: number): void {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.camYaw = yaw;
    this.speed = 0;
    this.y = this.world.ground(x, z);
    this.fresh = true;
  }

  /** Corners and nose of the car at (x, z) facing yaw are all free. */
  private fits(x: number, z: number, yaw: number): boolean {
    if (x < 3 || z < 3 || x > WORLD_SIZE - 3 || z > WORLD_SIZE - 3) return false;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    for (const [f, r] of [[HALF_L, HALF_W], [HALF_L, -HALF_W], [-HALF_L, HALF_W], [-HALF_L, -HALF_W], [HALF_L + 0.3, 0]]) if (this.world.blocked(x + fx * f + rx * r, z + fz * f + rz * r)) return false;
    return true;
  }

  get kmh(): number {
    return Math.abs(this.speed) * 3.6;
  }

  update(dt: number, input: DriveInput): void {
    const road = this.world.onRoad(this.x, this.z);
    const top = road ? ROAD_SPEED : OFFROAD_SPEED;
    // Gas, brake, reverse, drag.
    if (input.throttle > 0) this.speed += (this.speed < 0 ? BRAKE : ACCEL) * dt;
    else if (input.throttle < 0) this.speed -= (this.speed > 0 ? BRAKE : ACCEL * 0.6) * dt;
    else this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), DRAG * dt);
    if (input.brake) this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), BRAKE * 1.4 * dt);
    // Off the road the car slows to a crawl.
    if (this.speed > top) this.speed = Math.max(top, this.speed - BRAKE * dt);
    this.speed = clamp(this.speed, -REVERSE_SPEED, ROAD_SPEED);
    // Steering bites with speed (and turns the other way backwards).
    const grip = Math.min(1, Math.abs(this.speed) / 6) * Math.sign(this.speed);
    const yaw = this.yaw - input.steer * TURN * grip * dt;
    // Moved in short steps, so a fast car cannot pass through a thin wall or another car.
    const steps = Math.max(1, Math.ceil((Math.abs(this.speed) * dt) / 0.4));
    for (let k = 0; k < steps; k++) {
      const turn = this.yaw + (yaw - this.yaw) / (steps - k);
      const nx = this.x - Math.sin(turn) * this.speed * (dt / steps);
      const nz = this.z - Math.cos(turn) * this.speed * (dt / steps);
      if (this.fits(nx, nz, turn)) {
        this.x = nx;
        this.z = nz;
        this.yaw = turn;
      } else {
        // A crash: the car stops dead and bounces back a little (harder the faster it went).
        if (Math.abs(this.speed) > 3) this.crashes++;
        if (this.fits(this.x, this.z, turn)) this.yaw = turn;
        this.speed *= -0.25;
        break;
      }
    }
    const g = this.world.ground(this.x, this.z);
    this.y += (g - this.y) * dampFactor(14, dt);
    if (this.y < g - 0.3) this.y = g - 0.3;
    const front = this.world.ground(this.x - Math.sin(this.yaw) * 2, this.z - Math.cos(this.yaw) * 2);
    const back = this.world.ground(this.x + Math.sin(this.yaw) * 2, this.z + Math.cos(this.yaw) * 2);
    this.pitch = Math.atan2(front - back, 4);
  }

  /** Chase camera: behind and above the car, swinging after it, looking a little ahead. */
  apply(camera: PerspectiveCamera, dt: number): void {
    this.camYaw += Math.atan2(Math.sin(this.yaw - this.camYaw), Math.cos(this.yaw - this.camYaw)) * dampFactor(this.fresh ? 1000 : 4, dt);
    const back = 9 + this.kmh * 0.03;
    const tx = this.x + Math.sin(this.camYaw) * back;
    const tz = this.z + Math.cos(this.camYaw) * back;
    const ty = Math.max(this.world.ground(tx, tz) + 1.5, this.y + 3.6);
    const k = this.fresh ? 1 : dampFactor(8, dt);
    this.camX += (tx - this.camX) * k;
    this.camY += (ty - this.camY) * k;
    this.camZ += (tz - this.camZ) * k;
    this.fresh = false;
    camera.position.set(this.camX, this.camY, this.camZ);
    camera.lookAt(this.x - Math.sin(this.yaw) * 4, this.y + 1.3, this.z - Math.cos(this.yaw) * 4);
    if (camera.near !== 0.1) {
      camera.near = 0.1;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }
}
