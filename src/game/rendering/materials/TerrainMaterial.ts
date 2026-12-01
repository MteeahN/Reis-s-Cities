import {
  Color,
  DataTexture,
  MeshStandardMaterial,
  NearestFilter,
  RedFormat,
  UnsignedByteType,
  Vector4,
  type IUniform,
} from 'three';
import { CELL_SIZE, CHUNK_CELLS, TILES_PER_SIDE, WATER_LEVEL, WORLD_SIZE } from '../../core/config';
import type { UnlockMap } from '../../world/UnlockMap';
import { nightUniform } from '../nightUniform';

export interface TerrainUniforms {
  uGridOpacity: IUniform<number>;
  uHoverRect: IUniform<Vector4>;
  uHoverColor: IUniform<Color>;
  /** 1 just after the highlight moved, fading to 0 (a little pop). */
  uHoverPulse: IUniform<number>;
  uUnlockMask: IUniform<DataTexture>;
  /** Zone overlay (see ZoneOverlay): R zone, G zoneable, B built, A preview. */
  uZoneTex: IUniform<DataTexture>;
  /** 0 = normal view, 1 = zoning tool active (stronger overlay). */
  uZoneMode: IUniform<number>;
  uPreviewColor: IUniform<Color>;
  /** Info layer colours (RGBA per cell; alpha = strength). */
  uInfoTex: IUniform<DataTexture>;
  uInfoMode: IUniform<number>;
  /** 0 day … 1 night: dims the self-lit overlays so they don't glow in the dark. */
  uNight: IUniform<number>;
  /** Ground paint (one texel per PAINT_STEP m; R = paint id). */
  uPaintTex: IUniform<DataTexture>;
}

/**
 * Terrain shading is a MeshStandardMaterial (so it gets PBR lighting, shadows
 * and fog for free) with shader injections for: ground detail (meadow tones
 * over large patches, fine grass and a few flowers up close, bare earth,
 * rock strata on steep ground, wet sand at the waterline and a murky tint
 * under water), the build grid, the hover/footprint highlight, locked-land
 * tint and the owned-land border. All overlays are GPU-side — no extra geometry.
 */
export class TerrainMaterial extends MeshStandardMaterial {
  readonly uniforms: TerrainUniforms;
  private readonly maskData: Uint8Array;

  constructor(private readonly unlock: UnlockMap) {
    super({ vertexColors: true, roughness: 0.96, metalness: 0 });
    this.maskData = new Uint8Array(TILES_PER_SIDE * TILES_PER_SIDE);
    const mask = new DataTexture(this.maskData, TILES_PER_SIDE, TILES_PER_SIDE, RedFormat, UnsignedByteType);
    mask.magFilter = NearestFilter;
    mask.minFilter = NearestFilter;
    mask.generateMipmaps = false;
    this.uniforms = {
      uGridOpacity: { value: 0 },
      uHoverRect: { value: new Vector4(1, 1, 0, 0) },
      uHoverColor: { value: new Color(0x4fe3b0) },
      uHoverPulse: { value: 0 },
      uUnlockMask: { value: mask },
      uZoneTex: { value: emptyZoneTex() },
      uZoneMode: { value: 0 },
      uPreviewColor: { value: new Color(0x4ade80) },
      uInfoTex: { value: emptyZoneTex() },
      uInfoMode: { value: 0 },
      uNight: nightUniform,
      uPaintTex: { value: emptyZoneTex() },
    };
    this.syncUnlockMask();
    unlock.onChange(() => this.syncUnlockMask());

    this.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldPos;\nvarying vec3 vWorldNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWorldNormal = normalize(mat3(modelMatrix) * objectNormal);');

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${FRAGMENT_HEADER}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAGMENT_COLOR}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.38, rcWet);')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FRAGMENT_EMISSIVE}`);
    };
    this.customProgramCacheKey = () => 'reis-terrain-v7';
  }

  private syncUnlockMask(): void {
    // DataTexture row 0 is v=0 → z=0, matching world z mapping in the shader.
    for (let z = 0; z < TILES_PER_SIDE; z++) {
      for (let x = 0; x < TILES_PER_SIDE; x++) {
        this.maskData[z * TILES_PER_SIDE + x] = this.unlock.isTileUnlocked(x, z) ? 255 : 0;
      }
    }
    this.uniforms.uUnlockMask.value.needsUpdate = true;
  }

  /** Where the highlight is heading (it slides there, see `tick`). */
  private hoverTarget: Vector4 | null = null;

  setHover(minX: number, minZ: number, maxX: number, maxZ: number, color: Color | number): void {
    const shown = this.uniforms.uHoverRect.value;
    const t = this.hoverTarget;
    if (!t || shown.x > shown.z) {
      // Appears where it is (no slide in from elsewhere), with a pop.
      shown.set(minX, minZ, maxX, maxZ);
      this.uniforms.uHoverPulse.value = 1;
    } else if (t.x !== minX || t.y !== minZ || t.z !== maxX || t.w !== maxZ) {
      this.uniforms.uHoverPulse.value = Math.max(this.uniforms.uHoverPulse.value, 0.55);
    }
    this.hoverTarget = (t ?? new Vector4()).set(minX, minZ, maxX, maxZ);
    if (typeof color === 'number') this.uniforms.uHoverColor.value.setHex(color);
    else this.uniforms.uHoverColor.value.copy(color);
  }

  clearHover(): void {
    this.hoverTarget = null;
    this.uniforms.uHoverRect.value.set(1, 1, 0, 0);
  }

  /** Every frame: the highlight slides to its cell and its pop fades. */
  tick(dt: number): void {
    const t = this.hoverTarget;
    if (t) {
      const k = 1 - Math.exp(-dt * 24);
      const v = this.uniforms.uHoverRect.value;
      v.set(v.x + (t.x - v.x) * k, v.y + (t.y - v.y) * k, v.z + (t.z - v.z) * k, v.w + (t.w - v.w) * k);
      if (Math.abs(v.x - t.x) + Math.abs(v.y - t.y) + Math.abs(v.z - t.z) + Math.abs(v.w - t.w) < 0.01) v.copy(t);
    }
    this.uniforms.uHoverPulse.value *= Math.exp(-dt * 7);
  }
}

/** 1×1 placeholder until the city's zone overlay is attached. */
function emptyZoneTex(): DataTexture {
  const t = new DataTexture(new Uint8Array(4), 1, 1);
  t.needsUpdate = true;
  return t;
}

const FRAGMENT_HEADER = /* glsl */ `
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
float rcWet = 0.0;
const float WATER = ${WATER_LEVEL.toFixed(2)};
uniform float uGridOpacity;
uniform vec4 uHoverRect;
uniform vec3 uHoverColor;
uniform float uHoverPulse;
uniform sampler2D uUnlockMask;
uniform sampler2D uZoneTex;
uniform float uZoneMode;
uniform vec3 uPreviewColor;
uniform sampler2D uInfoTex;
uniform float uInfoMode;
uniform float uNight;
uniform sampler2D uPaintTex;
const float WORLD = ${WORLD_SIZE.toFixed(1)};
const float CELL = ${CELL_SIZE.toFixed(1)};
const float CHUNK = ${(CELL_SIZE * CHUNK_CELLS).toFixed(1)};

float rcHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float rcNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(rcHash(i), rcHash(i + vec2(1.0, 0.0)), u.x),
             mix(rcHash(i + vec2(0.0, 1.0)), rcHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float rcUnlocked(vec2 p) {
  if (p.x < 0.0 || p.y < 0.0 || p.x > WORLD || p.y > WORLD) return 0.0;
  return texture2D(uUnlockMask, p / WORLD).r;
}
/** Ground paint patterns in world space (ids as in data/decor PAINTS). */
vec3 rcPaint(float id, vec2 p) {
  float g = rcNoise(p * 3.1) * 0.5 + rcNoise(p * 0.6) * 0.5;
  if (id > 8.5) {
    if (id < 9.5) {
      // Marble: big light slabs with faint veins.
      vec2 f = fract(p / 1.2);
      float edge = smoothstep(0.0, 0.02 + fwidth(p.x), min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 1.2);
      float vein = smoothstep(0.47, 0.5, abs(rcNoise(p * 1.7 + rcHash(floor(p / 1.2)) * 9.0) - 0.5) + 0.46);
      return mix(vec3(0.35, 0.34, 0.32), vec3(0.62, 0.6, 0.56) * (0.94 + 0.08 * g) - vein * 0.06, edge);
    }
    if (id < 10.5) {
      // Terracotta tiles.
      vec2 q = p / 0.4;
      vec2 f = fract(q);
      float edge = smoothstep(0.0, 0.05 + fwidth(q.x), min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
      return mix(vec3(0.2, 0.12, 0.08), vec3(0.45, 0.17, 0.07) * (0.8 + 0.35 * rcHash(floor(q))), edge);
    }
    if (id < 11.5) {
      // Grass pavers: a concrete grid with grass in the holes.
      vec2 f = fract(p / 0.6);
      float hole = step(0.18, f.x) * step(f.x, 0.82) * step(0.18, f.y) * step(f.y, 0.82);
      return mix(vec3(0.3, 0.29, 0.27) * (0.9 + 0.15 * g), vec3(0.11, 0.24, 0.06) * (0.85 + 0.3 * rcNoise(p * 7.0)), hole);
    }
    if (id < 12.5) return vec3(0.12, 0.075, 0.045) * (0.75 + 0.45 * rcNoise(p * 6.0) + 0.1 * g);
    if (id < 13.5) {
      // Mosaic: small tiles in blues, white and ochre.
      vec2 q = p / 0.16;
      vec2 f = fract(q);
      float edge = smoothstep(0.0, 0.08 + fwidth(q.x), min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
      float h = rcHash(floor(q));
      vec3 face = h < 0.4 ? vec3(0.07, 0.2, 0.38) : h < 0.7 ? vec3(0.12, 0.32, 0.45) : h < 0.88 ? vec3(0.6, 0.58, 0.52) : vec3(0.5, 0.33, 0.08);
      return mix(vec3(0.4, 0.39, 0.36), face, edge);
    }
    if (id < 14.5) {
      // Meadow with many flowers.
      vec3 grass = vec3(0.13, 0.27, 0.07) * (0.8 + 0.35 * rcNoise(p * 4.0) + 0.15 * g);
      vec2 fc = floor(p * 2.2);
      vec2 fo = fract(p * 2.2) - 0.5;
      float h = rcHash(fc);
      float flower = step(0.82, h) * (1.0 - smoothstep(0.12, 0.22, length(fo)));
      vec3 petal = h > 0.95 ? vec3(0.75, 0.1, 0.1) : h > 0.9 ? vec3(0.85, 0.7, 0.1) : h > 0.86 ? vec3(0.45, 0.25, 0.65) : vec3(0.85, 0.85, 0.88);
      return mix(grass, petal, flower);
    }
    // Cobbles: rounded stones in staggered rows.
    vec2 q = p / vec2(0.32, 0.28);
    q.x += step(1.0, mod(floor(q.y), 2.0)) * 0.5;
    vec2 f = fract(q) - 0.5;
    float stone = 1.0 - smoothstep(0.34, 0.46 + fwidth(q.x), length(f * vec2(1.0, 1.1)));
    return mix(vec3(0.06, 0.055, 0.05), vec3(0.2, 0.19, 0.17) * (0.7 + 0.55 * rcHash(floor(q))), stone);
  }
  if (id > 3.5 && id < 5.5) {
    // Gravel (4) and sand (5): speckled.
    vec3 base = id < 4.5 ? vec3(0.36, 0.31, 0.23) : vec3(0.55, 0.47, 0.30);
    return base * (0.82 + 0.3 * rcNoise(p * 9.0) + 0.1 * g);
  }
  if (id > 5.5 && id < 6.5) {
    // Lawn: mowing stripes.
    float stripe = step(0.5, fract(p.x / 3.0));
    return vec3(0.12, 0.27, 0.06) * (0.85 + 0.18 * stripe + 0.15 * g);
  }
  if (id > 7.5) return vec3(0.05, 0.052, 0.056) * (0.85 + 0.3 * g);
  if (id > 6.5) {
    // Wood deck: boards along x.
    float row = floor(p.y / 0.22);
    float seam = 1.0 - smoothstep(0.0, 0.02 + fwidth(p.y), min(fract(p.y / 0.22), 1.0 - fract(p.y / 0.22)) * 0.22);
    float tone = rcHash(vec2(row, floor((p.x + row * 1.7) / 2.4)));
    return mix(vec3(0.30, 0.17, 0.08) * (0.8 + 0.35 * tone), vec3(0.08, 0.05, 0.03), seam);
  }
  vec2 size = id < 1.5 ? vec2(0.45) : id < 2.5 ? vec2(1.0) : vec2(0.5, 0.25);
  vec2 q = p / size;
  if (id < 1.5 || id > 2.5) q.x += step(1.0, mod(floor(q.y), 2.0)) * 0.5;
  vec2 f = fract(q);
  float edge = min(min(f.x, 1.0 - f.x) * size.x, min(f.y, 1.0 - f.y) * size.y);
  float stone = smoothstep(0.012, 0.03 + fwidth(p.x), edge);
  float tone = rcHash(floor(q));
  vec3 face = id < 1.5 ? vec3(0.19, 0.185, 0.17) * (0.75 + 0.5 * tone)
    : id < 2.5 ? (mod(floor(q.x) + floor(q.y), 2.0) < 0.5 ? vec3(0.42, 0.40, 0.36) : vec3(0.34, 0.31, 0.27)) * (0.95 + 0.1 * g)
    : vec3(0.30, 0.11, 0.07) * (0.75 + 0.45 * tone);
  return mix(vec3(0.07, 0.066, 0.06), face, stone);
}

float rcGridLine(vec2 coord) {
  vec2 w = fwidth(coord);
  vec2 l = abs(fract(coord - 0.5) - 0.5) / max(w, vec2(1e-4));
  return 1.0 - min(min(l.x, l.y), 1.0);
}
`;

const FRAGMENT_COLOR = /* glsl */ `
{
  vec2 p = vWorldPos.xz;
  float n = rcNoise(p * 0.42) * 0.35 + rcNoise(p * 0.11) * 0.35 + rcNoise(p * 0.023) * 0.3;
  diffuseColor.rgb *= 0.84 + 0.3 * n;
  // Ground detail. Grass is where the base colour is clearly green.
  float grassy = smoothstep(0.015, 0.09, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
  // Large patches: fresh green in places, sun-dried and yellower in others.
  float macro = rcNoise(p * 0.0042) * 0.65 + rcNoise(p * 0.017 + 3.7) * 0.35;
  vec3 meadow = mix(vec3(0.86, 1.06, 0.8), vec3(1.16, 1.03, 0.7), smoothstep(0.3, 0.75, macro));
  diffuseColor.rgb *= mix(vec3(1.0), meadow, grassy);
  // Mottled turf: soft-edged darker blotches of thicker grass, a few metres across.
  float blot = smoothstep(0.5, 0.6, rcNoise(p * 0.085 + rcNoise(p * 0.31) * 0.9));
  float blot2 = smoothstep(0.55, 0.62, rcNoise(p * 0.21 + 5.3));
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.8, 0.86, 0.78) * (1.0 - 0.05 * blot2), max(blot, blot2 * 0.6) * grassy);
  // Up close: blades of grass and a few flowers (faded out with distance, so no shimmer).
  float near = 1.0 - smoothstep(0.05, 0.3, length(fwidth(p)));
  if (near > 0.0 && grassy > 0.0) {
    float blades = rcNoise(vec2(p.x * 9.0, p.y * 2.3) + rcNoise(p * 0.8) * 3.0) * 0.6 + rcNoise(p * 4.3) * 0.4;
    diffuseColor.rgb *= 1.0 + (blades - 0.5) * 0.32 * near * grassy;
    vec2 fc = floor(p * 1.6);
    vec2 fo = fract(p * 1.6) - 0.5;
    float flower = step(0.993, rcHash(fc)) * step(0.42, macro) * (1.0 - smoothstep(0.1, 0.19, length(fo))) * near * grassy;
    vec3 petal = rcHash(fc + 7.1) > 0.5 ? vec3(0.85, 0.72, 0.12) : vec3(0.82, 0.82, 0.86);
    diffuseColor.rgb = mix(diffuseColor.rgb, petal, flower);
  }
  // Bare earth showing through here and there.
  float dirt = smoothstep(0.66, 0.78, rcNoise(p * 0.021 + 11.3)) * smoothstep(0.4, 0.7, rcNoise(p * 0.09));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.15, 0.085) * (0.85 + 0.3 * n), dirt * grassy * 0.32);
  // Steep ground: layered rock.
  float steep = smoothstep(0.22, 0.45, 1.0 - clamp(vWorldNormal.y, 0.0, 1.0));
  if (steep > 0.0) {
    float strata = rcNoise(vec2((p.x + p.y) * 0.04, vWorldPos.y * 0.9)) * 0.6 + rcNoise(p * 0.5) * 0.4;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.225, 0.2) * (0.7 + 0.6 * strata), steep * 0.75);
  }
  // The waterline: darker wet sand (and glossier, see roughness); under water a murky tint.
  float above = vWorldPos.y - WATER;
  rcWet = (1.0 - smoothstep(0.1, 0.9, above)) * step(-0.05, above);
  diffuseColor.rgb *= 1.0 - 0.35 * rcWet;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.1, 0.085), smoothstep(0.0, 2.5, -above) * 0.55);
  if (p.x >= 0.0 && p.y >= 0.0 && p.x <= WORLD && p.y <= WORLD) {
    float pid = floor(texture2D(uPaintTex, p / WORLD).r * 255.0 + 0.5);
    if (pid > 0.5) diffuseColor.rgb = rcPaint(pid, p);
  }

  float ul = rcUnlocked(p);
  float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  vec3 locked = mix(vec3(lum), diffuseColor.rgb, 0.62) * 0.86;
  diffuseColor.rgb = mix(locked, diffuseColor.rgb, ul);

  if (p.x >= 0.0 && p.y >= 0.0 && p.x <= WORLD && p.y <= WORLD) {
    vec4 zt = texture2D(uZoneTex, p / WORLD);
    // Zones are drawn as lots along the roads while zoning (ZoneOverlay); here only a faint dimming under them.
    if (uInfoMode < 0.5 && uZoneMode > 0.5 && zt.g > 0.5 && zt.b < 0.5) diffuseColor.rgb *= 0.92;
  }
  if (uInfoMode > 0.5) {
    float l2 = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    diffuseColor.rgb = mix(vec3(l2), diffuseColor.rgb, 0.3) * 0.7;
    if (p.x >= 0.0 && p.y >= 0.0 && p.x <= WORLD && p.y <= WORLD) {
      vec4 info = texture2D(uInfoTex, p / WORLD);
      diffuseColor.rgb = mix(diffuseColor.rgb, info.rgb, info.a);
    }
  }

  if (uGridOpacity > 0.001) {
    float inMap = step(0.0, p.x) * step(p.x, WORLD) * step(0.0, p.y) * step(p.y, WORLD);
    vec2 g = p / CELL;
    float fade = 1.0 - smoothstep(0.3, 0.85, max(fwidth(g.x), fwidth(g.y)));
    float minor = rcGridLine(g) * fade * ul;
    float major = rcGridLine(p / CHUNK) * inMap;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.97, 1.0), uGridOpacity * (minor * 0.15 + major * 0.32));
  }
}
`;

const FRAGMENT_EMISSIVE = /* glsl */ `
{
  vec2 p = vWorldPos.xz;
  if (uHoverRect.x <= uHoverRect.z) {
    // The highlight swells a little as it pops in.
    vec4 hr = uHoverRect + vec4(-1.0, -1.0, 1.0, 1.0) * uHoverPulse * 0.45;
    vec2 ins2 = step(hr.xy, p) * step(p, hr.zw);
    float ins = ins2.x * ins2.y;
    vec2 dmin = p - hr.xy;
    vec2 dmax = hr.zw - p;
    float edgeD = min(min(dmin.x, dmin.y), min(dmax.x, dmax.y));
    float edgeW = fwidth(p.x) * 1.6 + 0.3;
    float edge = ins * (1.0 - smoothstep(0.0, edgeW, edgeD));
    // A pale rim inside the edge, a faint fill.
    float rim = ins * (1.0 - smoothstep(edgeW, edgeW + 0.5, edgeD)) * (1.0 - edge);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.95, 0.9), rim * 0.35 + ins * 0.06);
    totalEmissiveRadiance += uHoverColor * (ins * 0.14 + edge * (0.85 + uHoverPulse * 0.8));
    // Ink corner marks just outside each corner (like a selection frame on a drawing).
    vec2 size = hr.zw - hr.xy;
    float arm = clamp(min(size.x, size.y) * 0.28, 0.8, 2.6);
    vec2 c0 = hr.xy - 0.35;
    vec2 c1 = hr.zw + 0.35;
    vec2 q = vec2(p.x < (hr.x + hr.z) * 0.5 ? p.x - c0.x : c1.x - p.x, p.y < (hr.y + hr.w) * 0.5 ? p.y - c0.y : c1.y - p.y);
    float lw = fwidth(p.x) * 2.2 + 0.2;
    float markX = step(0.0, q.x) * step(q.x, arm) * (1.0 - smoothstep(0.0, lw, abs(q.y)));
    float markY = step(0.0, q.y) * step(q.y, arm) * (1.0 - smoothstep(0.0, lw, abs(q.x)));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.035, 0.05), max(markX, markY));
    // The cell grid shows faintly around the cursor, fading out with distance.
    vec2 hc = (hr.xy + hr.zw) * 0.5;
    float around = 1.0 - smoothstep(max(size.x, size.y) * 0.5 + 4.0, max(size.x, size.y) * 0.5 + 26.0, length(p - hc));
    float gl = rcGridLine(p / CELL) * (1.0 - smoothstep(0.3, 0.85, max(fwidth(p.x / CELL), fwidth(p.y / CELL))));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.97, 1.0), gl * around * 0.4);
  }
  float e = max(2.0, fwidth(p.x) * 1.5);
  float c = rcUnlocked(p);
  float diff = abs(c - rcUnlocked(p + vec2(e, 0.0))) + abs(c - rcUnlocked(p - vec2(e, 0.0)))
             + abs(c - rcUnlocked(p + vec2(0.0, e))) + abs(c - rcUnlocked(p - vec2(0.0, e)));
  totalEmissiveRadiance += vec3(1.0, 0.82, 0.42) * min(diff, 1.0) * mix(0.5, 0.2, uNight);
}
`;
