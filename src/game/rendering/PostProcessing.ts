import { HalfFloatType, type Camera, type Scene, Vector2, type WebGLRenderer, WebGLRenderTarget } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { needsGrade, type Look } from './Looks';

/** Saturation, contrast and tint on the final (display) colours. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uSaturation: { value: 1 }, uContrast: { value: 1 }, uTint: { value: [0, 0, 0] }, uPaper: { value: 0 }, uRes: { value: new Vector2(1, 1) } },
  vertexShader: `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse;
uniform float uSaturation;
uniform float uContrast;
uniform vec3 uTint;
uniform float uPaper;
uniform vec2 uRes;
varying vec2 vUv;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec2 px = vUv * uRes;
  // A hand's wobble: lines and edges waver a little, like drawn by hand.
  vec2 wob = (vec2(vnoise(px * 0.018), vnoise(px * 0.018 + 17.3)) - 0.5) * 2.2 * uPaper / uRes;
  vec4 c = texture2D(tDiffuse, vUv + wob);
  float l = luma(c.rgb);
  vec3 col = mix(vec3(l), c.rgb, uSaturation);
  col = (col - 0.5) * uContrast + 0.5 + uTint;
  if (uPaper > 0.0) {
    vec2 t = 1.0 / uRes;
    // Pencil lines where the picture changes sharply (Sobel on brightness).
    float tl = luma(texture2D(tDiffuse, vUv + wob + vec2(-t.x, t.y)).rgb);
    float tc = luma(texture2D(tDiffuse, vUv + wob + vec2(0.0, t.y)).rgb);
    float tr = luma(texture2D(tDiffuse, vUv + wob + vec2(t.x, t.y)).rgb);
    float ml = luma(texture2D(tDiffuse, vUv + wob + vec2(-t.x, 0.0)).rgb);
    float mr = luma(texture2D(tDiffuse, vUv + wob + vec2(t.x, 0.0)).rgb);
    float bl = luma(texture2D(tDiffuse, vUv + wob + vec2(-t.x, -t.y)).rgb);
    float bc = luma(texture2D(tDiffuse, vUv + wob + vec2(0.0, -t.y)).rgb);
    float br = luma(texture2D(tDiffuse, vUv + wob + vec2(t.x, -t.y)).rgb);
    float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
    float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
    float edge = smoothstep(0.12, 0.42, length(vec2(gx, gy)));
    // Watercolour: colours flatten into a few washes and pale towards the paper.
    vec3 washed = floor(col * 7.0 + 0.5) / 7.0;
    col = mix(col, washed, 0.35);
    vec3 paper = vec3(0.965, 0.94, 0.875);
    float grain = vnoise(px * 0.9) * 0.55 + vnoise(px * 0.23) * 0.45;
    float fibres = vnoise(vec2(px.x * 0.05, px.y * 1.3));
    col = mix(paper, col, 0.8) * (0.95 + 0.07 * grain) - 0.025 * fibres;
    // Pencil hatching in the shadows: one direction, crossed where it is darker.
    vec3 pencil = vec3(0.24, 0.22, 0.2);
    float d1 = fract((px.x + px.y) / 6.0);
    float d2 = fract((px.x - px.y) / 6.0);
    float jitter = vnoise(px * 0.08) * 0.25;
    float h1 = (1.0 - smoothstep(0.08, 0.22, abs(d1 - 0.5 + jitter * 0.4) - 0.3)) * (1.0 - smoothstep(0.34, 0.5, l));
    float h2 = (1.0 - smoothstep(0.08, 0.22, abs(d2 - 0.5 - jitter * 0.4) - 0.3)) * (1.0 - smoothstep(0.16, 0.3, l));
    col = mix(col, pencil, clamp(h1 * 0.22 + h2 * 0.22, 0.0, 0.4) * uPaper);
    col = mix(col, pencil, edge * 0.55 * uPaper);
    // Paper darkens a touch towards the corners.
    vec2 q = vUv - 0.5;
    col *= 1.0 - dot(q, q) * 0.28 * uPaper;
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);
}`,
};

/**
 * Optional bloom (glow around lit windows, street lamps, headlights and the
 * sun) and colour grading for picture looks. When neither is on the scene
 * renders straight to the canvas with no extra cost. Bloom is gentle by day
 * and stronger at night.
 */
export class PostProcessing {
  enabled = false;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private grade: ShaderPass | null = null;
  private grading = false;
  private look: Look | null = null;
  private width = 1;
  private height = 1;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
    private readonly camera: Camera,
  ) {}

  private ensure(): EffectComposer {
    if (this.composer) return this.composer;
    const target = new WebGLRenderTarget(this.width, this.height, { type: HalfFloatType, samples: 4 });
    const c = new EffectComposer(this.renderer, target);
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new Vector2(this.width, this.height), 0.4, 0.45, 2.4);
    c.addPass(this.bloom);
    c.addPass(new OutputPass());
    // Grading works on display colours, after tone mapping and sRGB.
    this.grade = new ShaderPass(GradeShader);
    c.addPass(this.grade);
    this.applyLook();
    c.setPixelRatio(this.renderer.getPixelRatio());
    c.setSize(this.width, this.height);
    this.composer = c;
    return c;
  }

  setEnabled(v: boolean): void {
    this.enabled = v;
    if (v || this.grading) this.ensure();
    if (this.bloom) this.bloom.enabled = v;
  }

  /** Grading of a picture look (the standard look needs none). */
  setLook(look: Look): void {
    this.look = look;
    this.grading = needsGrade(look);
    if (this.grading) this.ensure();
    this.applyLook();
  }

  private applyLook(): void {
    if (this.bloom) this.bloom.enabled = this.enabled;
    if (!this.grade || !this.look) return;
    this.grade.enabled = this.grading;
    this.grade.uniforms.uSaturation.value = this.look.saturation;
    this.grade.uniforms.uContrast.value = this.look.contrast;
    this.grade.uniforms.uTint.value = this.look.tint;
    this.grade.uniforms.uPaper.value = this.look.paper ?? 0;
    this.grade.uniforms.uRes.value.set(this.width * this.renderer.getPixelRatio(), this.height * this.renderer.getPixelRatio());
  }

  setSize(w: number, h: number): void {
    this.width = w;
    this.height = h;
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
    this.grade?.uniforms.uRes.value.set(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio());
  }

  /** @param night 0–1: lowers the threshold and raises the strength after dark. */
  render(night: number): void {
    if (!this.enabled && !this.grading) {
      this.renderer.render(this.scene, this.camera);
      return;
    }
    const c = this.ensure();
    // Gentle at night: lit windows and lamps glow softly instead of flaring.
    this.bloom!.threshold = 2.6 - 1.3 * night;
    this.bloom!.strength = 0.22 + 0.26 * night;
    c.render();
  }

  dispose(): void {
    this.composer?.dispose();
    this.bloom?.dispose();
    this.grade?.dispose();
  }
}
