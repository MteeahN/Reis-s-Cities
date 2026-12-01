import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/game/camera/CameraController';
import type { Input } from '../../src/game/core/Input';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../src/game/core/settings';

/** Holds W for every frame. */
function heldW(): Input {
  return { consume: () => ({ dx: 0, dy: 0, wheel: 0 }), isDown: (k: string) => k === 'KeyW', buttons: new Set<number>() } as unknown as Input;
}

function panAfter(seconds: number, setup: (c: CameraController) => void): number {
  const c = new CameraController(1, () => 0);
  setup(c);
  const z0 = c.target.z;
  const x0 = c.target.x;
  const input = heldW();
  for (let t = 0; t < seconds; t += 1 / 60) c.update(1 / 60, input, 800, null);
  return Math.hypot(c.target.x - x0, c.target.z - z0);
}

describe('Settings: performance and camera', () => {
  it('new settings default sensibly and refuse bad values', () => {
    expect(DEFAULT_SETTINGS.gameplay).toMatchObject({ fpsCap: 0, cameraSpeed: 1, slowCamera: false });
    const s = sanitizeSettings({ gameplay: { fpsCap: 45, cameraSpeed: 9, slowCamera: 'yes', uiScale: 1.5 } });
    expect(s.gameplay.fpsCap).toBe(0);
    expect(s.gameplay.cameraSpeed).toBe(1);
    expect(s.gameplay.slowCamera).toBe(false);
    expect(s.gameplay.uiScale).toBe(1.5);
    expect(sanitizeSettings({ gameplay: { fpsCap: 30, cameraSpeed: 2, slowCamera: true } }).gameplay).toMatchObject({ fpsCap: 30, cameraSpeed: 2, slowCamera: true });
  });

  it('the camera moves faster with a higher speed and much slower in the filming mode', () => {
    const normal = panAfter(1, () => {});
    const fast = panAfter(1, (c) => (c.speedScale = 2));
    const slow = panAfter(1, (c) => (c.slow = true));
    expect(fast).toBeGreaterThan(normal * 1.5);
    expect(slow).toBeLessThan(normal * 0.3);
  });
});
