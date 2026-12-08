// three.js renderer. Immediate mode: every frame three instanced sprite batches (ground decals, solid sprites,
// additive glows) are rebuilt from game state, over a shader-drawn ground. One renderer serves the overworld, the battle board and the
// title screen; Phaser draws the HUD on a transparent canvas above it.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { T, BIOMES } from '../sim/zone.js';
import { CLASS, ELEM, COLS, ROWS, HALF, cellX, cellZ, HEX_W } from '../data/core.js';
import { GROW } from './sprites.js';
import { stride } from './anim.js';

const TAU = Math.PI * 2, PPU = 12, SUN = 0.42, SLAB = 0.34;      // SUN: which way shadows fall on the ground (radians from +x toward the camera); SLAB: how tall the battle board stands
const hash = (x, z, s = 0) => { const n = Math.sin(x * 127.1 + z * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };

const SPRITE_VS = `
attribute vec3 iPos; attribute vec4 iSR; attribute vec4 iUV; attribute vec4 iCol;
uniform vec3 uCenter;
varying vec2 vUv; varying vec4 vCol; varying float vD;
void main(){
  vUv = iUV.xy + uv * iUV.zw; vCol = iCol;
  vec2 p = position.xy; vec3 wp;
  if (iSR.w > 1.5) { wp = iPos + vec3(p.x * iSR.x + p.y * iSR.y * cos(iSR.z), 0.0, p.y * iSR.y * sin(iSR.z)); }
  else if (iSR.w > 0.5) { vec2 q = vec2(p.x, p.y - 0.5) * iSR.xy; float c = cos(iSR.z), s = sin(iSR.z); q = vec2(q.x*c - q.y*s, q.x*s + q.y*c); wp = iPos + vec3(q.x, 0.0, q.y); }
  else { vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); wp = iPos + right * p.x * iSR.x + up * p.y * iSR.y; }
  vD = length(iPos.xz - uCenter.xz);
  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
}`;
// The atlas is sampled smooth and premultiplied. uMode: 0 solid sprites (cut out, depth-written), 1 additive glows,
// 2 decals blended onto the ground (shadows, board tiles).
const SPRITE_FS = `
uniform sampler2D map; uniform vec3 uFog; uniform float uMode; uniform vec2 uFogR;
varying vec2 vUv; varying vec4 vCol; varying float vD;
void main(){
  vec4 t = texture2D(map, vUv);
  float fog = smoothstep(uFogR.x, uFogR.y, vD);
  if (uMode > 1.5) { float a = t.a * (vCol.a > 0.0 ? min(vCol.a, 1.0) : 1.0) * (1.0 - fog); gl_FragColor = vec4(t.rgb / max(t.a, 0.001) * vCol.rgb * a, a); return; }
  if (uMode > 0.5) { gl_FragColor = vec4(t.rgb * vCol.rgb * min(vCol.a, 1.25) * 0.7 * (1.0 - fog), 1.0); return; }
  if (t.a < 0.5) discard;
  vec3 col = t.rgb / t.a * vCol.rgb;
  col = mix(col, vec3(1.0), clamp(vCol.a, 0.0, 1.0));     // hit flash
  if (vCol.a < 0.0) col = mix(col, vec3(dot(col, vec3(0.33))) * 0.6, -vCol.a);   // greyed out
  gl_FragColor = vec4(mix(col, uFog, fog), 1.0);
}`;

class Batch {
  // mode: 0 solid, 1 additive, 2 decal
  constructor(cap, tex, mode, frames, size) {
    this.cap = cap; this.n = 0; this.frames = frames; this.as = size; const additive = mode === 1, solid = mode === 0;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.aPos = mk('iPos', 3); this.aSR = mk('iSR', 4); this.aUV = mk('iUV', 4); this.aCol = mk('iCol', 4);
    this.uniforms = { map: { value: tex }, uFog: { value: new THREE.Color() }, uCenter: { value: new THREE.Vector3() }, uMode: { value: mode }, uFogR: { value: new THREE.Vector2(12, 20) } };
    const m = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: SPRITE_VS, fragmentShader: SPRITE_FS, side: THREE.DoubleSide, transparent: !solid, depthWrite: solid, blending: additive ? THREE.AdditiveBlending : solid ? THREE.NormalBlending : THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 3 : solid ? 2 : 1; this.geo = g;
  }
  begin() { this.n = 0; }
  // billboard anchored at its feet (x, y, z); w < 0 flips. flat = 1 lays the quad on the ground, centred, turned by rot;
  // flat = 2 lays it on the ground from its feet, leaning the way rot points: a cast shadow.
  add(frame, x, y, z, w, h, col = 0xffffff, a = 0, rot = 0, flat = 0) {
    const f = this.frames[frame]; if (!f || this.n >= this.cap) return;
    const i = this.n++, S = this.as;
    this.aPos.array.set([x, y, z], i * 3); this.aSR.array.set([w, h, rot, flat], i * 4);
    this.aUV.array.set([f.x / S, 1 - (f.y + f.h) / S, f.w / S, f.h / S], i * 4);
    this.aCol.array.set([((col >> 16) & 255) / 255, ((col >> 8) & 255) / 255, (col & 255) / 255, a], i * 4);
  }
  // a standing sprite at its natural size: PPU art units to a world unit, whatever resolution the frame was drawn at
  spr(frame, x, y, z, scale = 1, col = 0xffffff, a = 0, flip = 1, sy = 1) { const f = this.frames[frame]; if (f) { const k = scale / (PPU * f.s); this.add(frame, x, y, z, f.w * k * flip, f.h * k * sy, col, a); } }
  // the shadow a standing sprite throws: its own outline, laid along the ground away from the lamp
  shade(frame, x, z, scale = 1, flip = 1, len = 0.62, y = 0.022) { const f = this.frames[frame]; if (f) { const k = scale / (PPU * f.s); this.add(frame, x, y, z, f.w * k * flip, f.h * k * len, 0x05030c, 0.5, SUN, 2); } }
  end() { this.geo.instanceCount = this.n; this.aPos.needsUpdate = this.aSR.needsUpdate = this.aUV.needsUpdate = this.aCol.needsUpdate = true; }
}

// Six-sided blocks with flat-lit faces: the battle board and the bench are built from these, so they have real sides.
class Prisms {
  constructor(cap) {
    this.cap = cap; this.n = 0; const pos = [], nor = [], edge = [], g = new THREE.InstancedBufferGeometry();
    const V = k => { const a = Math.PI / 2 + k * Math.PI / 3; return [Math.cos(a), Math.sin(a)]; }, put = (x, y, z, nx, ny, nz, e) => { pos.push(x, y, z); nor.push(nx, ny, nz); edge.push(e); };
    for (let k = 0; k < 6; k++) {
      const [ax, az] = V(k), [bx, bz] = V(k + 1), nx = (ax + bx) / 1.7320508, nz = (az + bz) / 1.7320508;
      put(0, 0, 0, 0, 1, 0, 1); put(bx, 0, bz, 0, 1, 0, 0); put(ax, 0, az, 0, 1, 0, 0);                                                   // the top
      put(ax, 0, az, nx, 0, nz, 1); put(bx, 0, bz, nx, 0, nz, 1); put(bx, -1, bz, nx, 0, nz, 1); put(ax, 0, az, nx, 0, nz, 1); put(bx, -1, bz, nx, 0, nz, 1); put(ax, -1, az, nx, 0, nz, 1);   // a side
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aE', new THREE.Float32BufferAttribute(edge, 1));
    const mk = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.aPos = mk('iPos', 3); this.aCol = mk('iCol', 3); this.aSH = mk('iSH', 2);
    this.uniforms = { uFog: { value: new THREE.Color() }, uCenter: { value: new THREE.Vector3() }, uFogR: { value: new THREE.Vector2(12, 20) } };
    const m = new THREE.ShaderMaterial({ uniforms: this.uniforms, side: THREE.DoubleSide,
      vertexShader: `attribute vec3 iPos; attribute vec3 iCol; attribute vec2 iSH; attribute float aE; uniform vec3 uCenter; varying vec3 vCol; varying float vD, vE;
        void main(){ vec3 wp = vec3(position.x * iSH.x, position.y * iSH.y, position.z * iSH.x) + iPos; float l = max(0.0, dot(normal, normalize(vec3(-0.5, 0.78, 0.38)))); vCol = iCol * (normal.y > 0.5 ? 1.0 : 0.3 + 0.62 * l); vE = aE; vD = length(wp.xz - uCenter.xz); gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0); }`,
      fragmentShader: `uniform vec3 uFog; uniform vec2 uFogR; varying vec3 vCol; varying float vD, vE; void main(){ vec3 c = vCol * (vE < 0.09 ? 1.45 : 1.0); gl_FragColor = vec4(mix(c, uFog, smoothstep(uFogR.x, uFogR.y, vD)), 1.0); }` });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 0; this.geo = g;
  }
  begin() { this.n = 0; }
  // a block whose top face is centred on (x, y, z): r is the distance from the centre to a flat side, h its height
  add(x, y, z, r, h, col) { if (this.n >= this.cap) return; const i = this.n++; this.aPos.array.set([x, y, z], i * 3); this.aCol.array.set([((col >> 16) & 255) / 255, ((col >> 8) & 255) / 255, (col & 255) / 255], i * 3); this.aSH.array.set([r / 0.8660254, h], i * 2); }
  end() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSH.needsUpdate = true; }
}

// The ground: tile types come from a data texture; the four tiles round each point are blended and the blend is
// cut hard, so roads, grass and water meet along clean lines rather than squares. The whole is shaded as a
// field of flat triangles (one tone each), which gives it the same faceted, lit look as everything standing on it.
const GROUND_FS = `
precision highp float;
uniform sampler2D uMap; uniform vec2 uSize; uniform vec3 uG1, uG2, uPath, uTall, uWater, uFloor, uFog, uAcc, uCenter; uniform float uTime, uBeat, uFlat, uLava; uniform vec2 uFogR;
varying vec3 vW;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float tileAt(vec2 t){ if (t.x < 0.0 || t.y < 0.0 || t.x >= uSize.x || t.y >= uSize.y) return 3.0; return floor(texture2D(uMap, (t + 0.5) / uSize).r * 255.0 + 0.5); }
float peb(vec2 g, float thr){ vec2 c = floor(g), f = fract(g) - 0.5; float h = h21(c); f += (vec2(h21(c + 3.1), h21(c + 7.7)) - 0.5) * 0.3; return step(thr, h) * step(abs(f.x) + abs(f.y), 0.36); }
// a field of triangles: xy = the middle of the triangle the point lies in, z = a number of its own
vec3 tri(vec2 p){ vec2 s = vec2(p.x - p.y * 0.57735, p.y * 1.1547), i = floor(s), f = fract(s); float up = step(1.0, f.x + f.y); vec2 c = i + (1.0 + up) / 3.0; return vec3(c.x + c.y * 0.5, c.y * 0.866, h21(i * 2.0 + up + 0.37)); }
float is(float t, float k){ return step(k - 0.5, t) * step(t, k + 0.5); }
void main(){
  vec2 w = vW.xz, b = floor(w), f = fract(w);
  vec3 T1 = tri(w * 1.15), T2 = tri(w * 3.1 + 5.0);
  float n1 = vn(T1.xy / 1.15 * 1.3), n2 = T2.z, n3 = T1.z;
  // grass: two greens in broad drifts, laid as flat facets, each catching the light a little differently
  vec3 col = mix(uG1, uG2, smoothstep(0.3, 0.7, n1)) * (0.88 + 0.24 * n3);
  col *= 1.0 + 0.12 * peb(w * vec2(26.0, 9.0), 0.9);
  if (uFlat < 0.5) {
    float t00 = tileAt(b), t10 = tileAt(b + vec2(1.0, 0.0)), t01 = tileAt(b + vec2(0.0, 1.0)), t11 = tileAt(b + vec2(1.0, 1.0));
    vec4 k = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
    float path = dot(k, vec4(is(t00, 1.0), is(t10, 1.0), is(t01, 1.0), is(t11, 1.0)));
    float tall = dot(k, vec4(is(t00, 2.0), is(t10, 2.0), is(t01, 2.0), is(t11, 2.0)));
    float water = dot(k, vec4(is(t00, 4.0), is(t10, 4.0), is(t01, 4.0), is(t11, 4.0)));
    float wood = dot(k, vec4(is(t00, 3.0) + is(t00, 5.0), is(t10, 3.0) + is(t10, 5.0), is(t01, 3.0) + is(t01, 5.0), is(t11, 3.0) + is(t11, 5.0)));
    float wob = (n2 - 0.5) * 0.2;
    float mTall = smoothstep(0.49, 0.51, tall + wob), mPath = smoothstep(0.49, 0.51, path + wob), mWood = smoothstep(0.48, 0.52, wood + wob), mWater = smoothstep(0.49, 0.51, water + wob * 0.5);
    vec3 tallC = uTall * (0.8 + 0.22 * n2) * (0.9 + 0.22 * smoothstep(0.35, 0.65, fract(w.x * 6.0 + n2 * 3.0 + w.y * 1.5)));
    col = mix(col, tallC, mTall);
    vec3 pathC = uPath * (0.9 + 0.16 * n2) * (1.0 - 0.14 * peb(w * 9.0, 0.82)) * (1.0 + 0.1 * peb(w * 15.0 + 5.0, 0.88));
    col *= 1.0 - 0.2 * (step(0.4, path + wob) - mPath);                     // a worn edge where the road begins
    col = mix(col, pathC, mPath);
    col *= 1.0 - 0.26 * (step(0.3, wood + wob) - mWood);                    // shade under the trees' eaves
    col = mix(col, uFloor * (0.76 + 0.3 * n1) * (0.92 + 0.14 * n3), mWood);
    float wv = sin(w.x * 5.0 + uTime * 1.6 + w.y * 2.2 + n2 * 4.0) * 0.5 + 0.5;
    vec3 waterC = uWater * (0.88 + 0.22 * smoothstep(0.78, 0.96, wv));
    if (uLava > 0.5) waterC = uWater * (0.8 + 0.6 * smoothstep(0.5, 0.9, wv)) + vec3(0.3, 0.1, 0.0) * uBeat;
    float shore = step(0.4, water + wob * 0.5) - mWater;
    col = mix(col, mix(vec3(1.0), uWater * 1.6, uLava), 0.4 * shore);
    col = mix(col, waterC, mWater);
  }
  float d = length(vW.xz - uCenter.xz);
  col *= mix(1.12, 0.78, smoothstep(2.0, uFogR.x, d));
  col = mix(col, uFog, smoothstep(uFogR.x, uFogR.y, d));
  gl_FragColor = vec4(col, 1.0);
}`;
const FINAL = {
  uniforms: { tDiffuse: { value: null }, uFlash: { value: new THREE.Vector4(1, 1, 1, 0) }, uDrop: { value: 0 }, uVig: { value: 0.5 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec4 uFlash; uniform float uDrop, uVig; varying vec2 vUv;
  void main(){
    vec2 o = vUv - 0.5; float r = dot(o, o);
    vec2 ca = o * r * (0.004 + 0.03 * uDrop);
    vec3 c = vec3(texture2D(tDiffuse, vUv - ca).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + ca).b);
    float mx = max(c.r, max(c.g, c.b)); if (mx > 0.8) c *= (0.8 + (mx - 0.8) / (1.0 + (mx - 0.8) * 3.0)) / mx;
    c *= 1.0 - uVig * smoothstep(0.1, 0.62, r);
    c = mix(c, c * vec3(1.18, 0.92, 1.28), uDrop * 0.45);
    c = mix(c, uFlash.rgb, uFlash.a * (0.3 + 0.7 * smoothstep(0.0, 0.5, r)));
    gl_FragColor = vec4(c, 1.0);
  }`,
};

export class World {
  constructor(canvas, atlas, opts, anim = null) {
    this.opts = opts; this.atlas = atlas; this.frames = atlas.frames; this.canvas = canvas; this.anim = anim;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.setPixelRatio(1);
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(36, 1, 1, 200);
    const tex = this.tex = new THREE.CanvasTexture(atlas.canvas); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.premultiplyAlpha = true; tex.colorSpace = THREE.NoColorSpace; this.texV = atlas.version;
    this.main = new Batch(2600, tex, 0, atlas.frames, atlas.size); this.add = new Batch(2200, tex, 1, atlas.frames, atlas.size); this.dec = new Batch(2600, tex, 2, atlas.frames, atlas.size); this.blocks = new Prisms(120);
    const C = () => ({ value: new THREE.Color() });
    this.gu = { uMap: { value: null }, uSize: { value: new THREE.Vector2(1, 1) }, uG1: C(), uG2: C(), uPath: C(), uTall: C(), uWater: C(), uFloor: C(), uFog: C(), uAcc: C(), uCenter: { value: new THREE.Vector3() }, uTime: { value: 0 }, uBeat: { value: 0 }, uFlat: { value: 0 }, uLava: { value: 0 }, uFogR: { value: new THREE.Vector2(12, 20) } };
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(260, 260).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: this.gu, vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: GROUND_FS }));
    this.ground.frustumCulled = false;
    this.scene.add(this.ground, this.blocks.mesh, this.dec.mesh, this.main.mesh, this.add.mesh); this.batches = [this.main, this.add, this.dec];
    // frames of movement are in an atlas of their own (anim.js), so they get batches of their own: sprites and their shadows
    if (anim) { const t2 = this.tex2 = new THREE.CanvasTexture(anim.canvas); t2.magFilter = t2.minFilter = THREE.LinearFilter; t2.generateMipmaps = false; t2.premultiplyAlpha = true; t2.colorSpace = THREE.NoColorSpace; this.tex2V = anim.version;
      this.main2 = new Batch(300, t2, 0, anim.frames, anim.size); this.dec2 = new Batch(300, t2, 2, anim.frames, anim.size); this.scene.add(this.dec2.mesh, this.main2.mesh); this.batches.push(this.main2, this.dec2); }
    const gl = r.getContext();
    this.direct = !(r.capabilities.isWebGL2 !== false && (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')));
    this.composer = new EffectComposer(r); this.composer.addPass(new RenderPass(this.scene, this.cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.5, 0.9); this.composer.addPass(this.bloom);
    this.final = new ShaderPass(FINAL); this.composer.addPass(this.final);
    this.parts = []; this.rings = []; this.beams = []; this.nums = []; this.shots = []; this.pops = [];
    this.shakeA = 0; this.flashA = 0; this.flashC = new THREE.Color(1, 1, 1); this.t = 0; this.center = new THREE.Vector3(); this.camPos = new THREE.Vector3(); this.mode = '';
    this.v3 = new THREE.Vector3(); this.ray = new THREE.Raycaster(); this.B = BIOMES.meadow;
    this.setBiome('meadow'); this.resize();
  }
  setBiome(id) {
    const b = this.B = BIOMES[id] || BIOMES.meadow, u = this.gu; this.biomeId = id;
    u.uG1.value.set(b.g1); u.uG2.value.set(b.g2); u.uPath.value.set(b.path); u.uTall.value.set(b.tall); u.uWater.value.set(b.water); u.uFloor.value.set(b.floor); u.uFog.value.set(b.fog); u.uAcc.value.set(b.acc); u.uLava.value = b.lava ? 1 : 0;
    for (const q of [...this.batches, this.blocks]) q.uniforms.uFog.value.set(b.fog); this.scene.background = new THREE.Color(b.fog);
  }
  setMap(map) {
    if (this.mapTex) this.mapTex.dispose();
    const d = new Uint8Array(map.w * map.h * 4); for (let i = 0; i < map.w * map.h; i++) { d[i * 4] = map.t[i]; d[i * 4 + 3] = 255; }
    const t = this.mapTex = new THREE.DataTexture(d, map.w, map.h, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.NearestFilter; t.flipY = false; t.needsUpdate = true;
    this.gu.uMap.value = t; this.gu.uSize.value.set(map.w, map.h); this.map = map;
  }
  resize() {
    // Drawn at the screen's own resolution, up to two device pixels per CSS pixel and about three megapixels
    // (battery saver, or a device that cannot keep up, drops to roughly one).
    const w = window.innerWidth, h = window.innerHeight, k = Math.max(0.5, Math.min(window.devicePixelRatio || 1, this.opts.lowRes ? 1 : this.autoLow ? 1.25 : 2, Math.sqrt(3e6 / (w * h))));
    const iw = Math.max(2, Math.round(w * k)), ih = Math.max(2, Math.round(h * k)); this.res = k;
    this.renderer.setSize(iw, ih, false); this.composer.setSize(iw, ih); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.vw = w; this.vh = h;
  }
  fog(a, b) { this.gu.uFogR.value.set(a, b); for (const q of [...this.batches, this.blocks]) q.uniforms.uFogR.value.set(a, b); }
  // screen (css px) <-> world
  project(x, y, z) { const v = this.v3.set(x, y, z).project(this.cam); return { x: (v.x * 0.5 + 0.5) * this.vw, y: (-v.y * 0.5 + 0.5) * this.vh }; }
  unproject(sx, sy) { const v = new THREE.Vector2(sx / this.vw * 2 - 1, -(sy / this.vh) * 2 + 1); this.ray.setFromCamera(v, this.cam); const o = this.ray.ray.origin, d = this.ray.ray.direction, k = -o.y / d.y; return { x: o.x + d.x * k, z: o.z + d.z * k }; }

  // ---------- effects ----------
  burst(x, z, color, n, o = {}) { if (this.parts.length > 500) n = Math.ceil(n / 3); const sp = o.spd || 3; for (let k = 0; k < n; k++) { const a = Math.random() * TAU, v = sp * (0.3 + Math.random() * 0.7); this.parts.push({ x, y: o.y ?? 0.5, z, vx: Math.cos(a) * v, vy: (o.up || 0) + Math.random() * 3, vz: Math.sin(a) * v, life: 0.3 + Math.random() * 0.35, max: 0.65, color, size: (o.size || 0.12) * (0.7 + Math.random() * 0.6), drag: 2.5, grav: o.grav ?? 7, a: n > 12 ? 0.5 : 0.75 }); } }
  ring(x, z, r, color, dur = 0.4) { this.rings.push({ x, z, r, color, t: 0, dur }); }
  beam(x1, z1, x2, z2, color, w = 0.3, dur = 0.25, y = 0.6) { this.beams.push({ x1, z1, x2, z2, color, w, t: 0, dur, y }); }
  bolt(x1, z1, x2, z2, color) { let px = x1, pz = z1; const n = 4; for (let i = 1; i <= n; i++) { const k = i / n, jx = i < n ? (Math.random() - 0.5) * 0.5 : 0, jz = i < n ? (Math.random() - 0.5) * 0.5 : 0, nx = x1 + (x2 - x1) * k + jx, nz = z1 + (z2 - z1) * k + jz; this.beam(px, pz, nx, nz, color, 0.14, 0.22, 0.7); px = nx; pz = nz; } }
  num(x, z, v, color, big, y = 1.2) { if (this.nums.length < 26) this.nums.push({ x: x + (Math.random() - 0.5) * 0.4, z, v: Math.max(1, Math.round(v)), color, big, t: 0, y }); }
  pop(frame, x, z, color, o = {}) { this.pops.push({ frame, x, z, color, t: 0, dur: o.dur || 0.5, y: o.y ?? 1.2, size: o.size || 0.6, rise: o.rise ?? 1 }); }
  shot(x1, z1, x2, z2, color, dur, o = {}) { this.shots.push({ x1, z1, x2, z2, color, t: -(o.delay || 0), dur, big: o.big, arc: o.arc ?? 0.5 }); }
  shake(a) { if (this.opts.shake) this.shakeA = Math.min(1.2, Math.max(this.shakeA, a)); }
  flash(c, a) { this.flashC.set(c); this.flashA = Math.max(this.flashA, Math.min(a, 0.4)); }
  haptic(ms) { if (this.opts.haptics && typeof navigator !== 'undefined' && navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) { /* unsupported */ } } }
  resetFx() { this.parts.length = this.rings.length = this.beams.length = this.nums.length = this.shots.length = this.pops.length = 0; this.shakeA = 0; this.flashA = 0; }

  begin(dt, cx, cz, dist, tilt, beat, drop, snap) {
    this.t += dt; if (this.texV !== this.atlas.version) { this.tex.needsUpdate = true; this.texV = this.atlas.version; }
    if (this.anim && this.tex2V !== this.anim.version) { this.tex2.needsUpdate = true; this.tex2V = this.anim.version; }
    const sh = this.shakeA; this.shakeA = Math.max(0, sh - dt * 2.4); this.flashA = Math.max(0, this.flashA - dt * 2.2);
    this.center.set(cx, 0, cz); if (snap) this.camPos.copy(this.center); else this.camPos.lerp(this.center, 1 - Math.exp(-dt * 8));
    const sx = (Math.random() - 0.5) * sh * 0.5, sz = (Math.random() - 0.5) * sh * 0.5;
    this.cam.position.set(this.camPos.x + sx, dist * Math.sin(tilt), this.camPos.z + dist * Math.cos(tilt) + sz); this.cam.lookAt(this.camPos.x + sx, 0, this.camPos.z + sz); this.cam.updateMatrixWorld(); { const e = this.cam.matrixWorld.elements; this.upY = e[5]; this.upZ = e[6]; }   // which way is up on the screen: sprites stand along it
    const u = this.gu; u.uCenter.value.copy(this.camPos); u.uTime.value = this.t; u.uBeat.value = beat;
    for (const q of [...this.batches, this.blocks]) q.uniforms.uCenter.value.copy(this.camPos);
    this.final.uniforms.uFlash.value.set(this.flashC.r, this.flashC.g, this.flashC.b, this.flashA);
    this.final.uniforms.uDrop.value += ((drop ? 1 : 0) - this.final.uniforms.uDrop.value) * Math.min(1, dt * 6);
    if (dt > 0) { this.slow = (this.slow || 0) * 0.98 + (dt > 0.034 ? 0.02 : 0); if (this.slow > 0.7 && this.t > 8 && !this.autoLow) { this.autoLow = true; this.resize(); } }
    this.bloom.enabled = !!this.opts.bloom && !this.autoLow; this.bloom.strength = 0.3 + beat * 0.06 + (drop ? 0.16 : 0);
    for (const q of this.batches) q.begin(); this.blocks.begin(); this.ground.position.y = 0;
  }
  drawFx(dt) {
    const A = this.add, M = this.main;
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.life -= dt; if (p.life <= 0) { this.parts[i] = this.parts[this.parts.length - 1]; this.parts.pop(); continue; }
      const f = Math.exp(-(p.drag || 0) * dt); p.vx *= f; p.vz *= f; p.vy -= (p.grav || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.4; }
      const s = p.size * Math.min(1, p.life / p.max * 2); A.add('px', p.x, p.y, p.z, s, s, p.color, p.a || 0.75);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) { const r = this.rings[i]; r.t += dt; if (r.t >= r.dur) { this.rings.splice(i, 1); continue; } const q = r.t / r.dur, rad = r.r * (0.3 + 0.7 * Math.sqrt(q)) * 2; A.add('ring', r.x, 0.12, r.z, rad, rad, r.color, 1.0 * (1 - q), 0, 1); }
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i]; b.t += dt; if (b.t >= b.dur) { this.beams.splice(i, 1); continue; }
      const dx = b.x2 - b.x1, dz = b.z2 - b.z1, len = Math.hypot(dx, dz), a = Math.atan2(dz, dx), q = 1 - b.t / b.dur, bw = b.w * 2 * q;
      A.add('px', (b.x1 + b.x2) / 2, b.y, (b.z1 + b.z2) / 2, len, bw, b.color, 0.8, a, 1); A.add('px', (b.x1 + b.x2) / 2, b.y + 0.01, (b.z1 + b.z2) / 2, len, bw * 0.3, 0xffffff, 0.5, a, 1);
    }
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]; s.t += dt; if (s.t < 0) continue; if (s.t >= s.dur) { this.shots.splice(i, 1); this.burst(s.x2, s.z2, s.color, s.big ? 10 : 4, { spd: 2 }); continue; }
      const k = s.t / s.dur, x = s.x1 + (s.x2 - s.x1) * k, z = s.z1 + (s.z2 - s.z1) * k, y = 0.6 + Math.sin(k * Math.PI) * s.arc, sz = s.big ? 0.5 : 0.28;
      A.add('glow', x, y - sz, z, sz * 2.6, sz * 2.6, s.color, 0.75); A.add('orb', x, y - sz * 0.4, z, sz * 0.8, sz * 0.8, 0xffffff, 0.9);
      if (Math.random() < 0.6) this.parts.push({ x, y, z, vx: 0, vy: 0.3, vz: 0, life: 0.22, max: 0.22, color: s.color, size: s.big ? 0.2 : 0.12 });
    }
    for (let i = this.pops.length - 1; i >= 0; i--) { const p = this.pops[i]; p.t += dt; if (p.t >= p.dur) { this.pops.splice(i, 1); continue; } const q = p.t / p.dur, sc = p.size * (q < 0.15 ? 0.5 + q / 0.3 : 1) * (q > 0.8 ? (1 - q) * 5 : 1); A.add(p.frame, p.x, p.y + q * p.rise, p.z, sc, sc, p.color, 1.0); }
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i]; n.t += dt; if (n.t > 0.6) { this.nums.splice(i, 1); continue; }
      const s = String(n.v), sc = (n.big ? 0.4 : 0.27) * (n.t < 0.08 ? 1.5 : n.t > 0.45 ? (0.6 - n.t) / 0.15 : 1), w = sc * 0.72, y = n.y + n.t * 1.6;
      for (let k = 0; k < s.length; k++) M.add('d' + s[k], n.x + (k - (s.length - 1) / 2) * w * 0.66, y, n.z + 0.3 + k * 0.001, w, sc, n.color);
    }
  }
  finish() { for (const q of this.batches) q.end(); this.blocks.end(); if (this.direct) this.renderer.render(this.scene, this.cam); else this.composer.render(); }
  motes(cx, cz, spanX, spanZ, n) { const A = this.add, b = this.B; for (let k = 0; k < n; k++) { const hx = hash(k, 1), hz = hash(k, 2), ph = (this.t * (0.08 + hx * 0.12) + hz) % 1; A.add('soft', cx + (hx - 0.5) * spanX + Math.sin(this.t * 0.7 + k) * 0.6, ph * 3.5, cz + (hz - 0.5) * spanZ, 0.13, 0.13, b.mote, Math.sin(ph * Math.PI) * 0.7); } }
  camDist(halfW, halfH) { const t = Math.tan(this.cam.fov * Math.PI / 360); return Math.max(halfW / (t * this.cam.aspect), halfH / t); }
  // anything that stands on the ground (a tree, a person, a chest): the sprite, and the shadow it throws
  stand(frame, x, y, z, scale = 1, col = 0xffffff, a = 0, flip = 1, sy = 1) { const g = this.base || 0; this.dec.shade(frame, x + y * 0.5, z + y * 0.22, scale, flip, 0.62, g + 0.022); this.main.spr(frame, x, g + y, z, scale, col, a, flip, sy); }
  // A creature, standing: shared by every view. This is the one place creatures are drawn into the world, so it is
  // where a modelled creature (a mesh, or frames rendered from one) would take over from the drawn sprite.
  // o.pose: a frame of movement (see anim.js: 'w1', 'atk', 'eat', 'b' for its back...). Where the creature has that frame
  // it is drawn; where it has not, or has not yet, the single picture is.
  mon(frame, x, y, z, size, o = {}) {
    const f = this.frames[frame]; if (!f) return 0;
    const sc = size * 12 / 16, fly = f.fly ? 0.18 + 0.07 * Math.sin(this.t * 3 + x * 2) : 0, bob = o.bob ?? 0, sy = o.sy ?? 1, h = f.h / (PPU * f.s) * sc;
    const pose = o.pose ? this.posed(frame, o.pose) : null, lift = fly + bob + y;
    if (pose) { const k = sc * (GROW[+frame.split(':')[2]] || 1); this.dec2.shade(pose, x + lift * 0.5, z + lift * 0.22, k, o.flip ?? 1, o.shade ?? 0.62); this.main2.spr(pose, x, y + fly + bob, z, k, o.col ?? 0xffffff, o.flash ?? 0, o.flip ?? 1, sy); }
    else { this.dec.shade(frame, x + lift * 0.5, z + lift * 0.22, sc, o.flip ?? 1, o.shade ?? 0.62); this.main.spr(frame, x, y + fly + bob, z, sc, o.col ?? 0xffffff, o.flash ?? 0, o.flip ?? 1, sy); }
    this.monY = fly + bob + y; return h * sy;         // how far off the ground it floats, and how tall it stands on the screen
  }
  // The frame of a pose, once it is there to draw: a frame copied into the atlas this very frame is not on the screen's copy yet.
  posed(frame, pose) { const a = this.anim ? this.anim.get(frame, pose) : null; return a && this.anim.frames[a].at <= this.tex2V ? a : null; }
  // A person: as stand(), with a pose ('w1', 'cmd', 'b'...) where there is one.
  person(frame, x, y, z, scale = 1, o = {}) {
    const pose = o.pose ? this.posed(frame, o.pose) : null, g = this.base || 0;
    if (pose) { this.dec2.shade(pose, x + y * 0.5, z + y * 0.22, scale, o.flip ?? 1, 0.62, g + 0.022); this.main2.spr(pose, x, g + y, z, scale, o.col ?? 0xffffff, o.a ?? 0, o.flip ?? 1, o.sy ?? 1); }
    else this.stand(frame, x, y, z, scale, o.col ?? 0xffffff, o.a ?? 0, o.flip ?? 1, o.sy ?? 1);
  }

  // ---------- the overworld ----------
  // s: { map, px, py, moving, face, look, follower: { frame, x, y, hop }, ents: [{ kind, x, y, done, frame, ... }], beat, target: {x, y} | null }
  drawOverworld(s, dt) {
    const snap = this.mode !== 'world'; this.mode = 'world'; this.gu.uFlat.value = 0; this.final.uniforms.uVig.value = 0.55;
    const dist = this.camDist(4.6, this.cam.aspect > 1 ? 5.1 : 6.4); this.fog(10.5, 16);
    this.begin(dt, s.px, s.py - 0.6, dist, 0.92, s.beat, false, snap);
    const M = this.main, A = this.add, map = s.map, b = this.B, t = this.t, cx = this.camPos.x, cz = this.camPos.z;
    const hw = this.cam.aspect > 1 ? 14 : 9, x0 = Math.floor(cx - hw), x1 = Math.ceil(cx + hw), y0 = Math.floor(cz - 13), y1 = Math.ceil(cz + 8);
    const tallC = new THREE.Color(b.tall).multiplyScalar(1.35).getHex(), at = (x, y) => (x < 0 || y < 0 || x >= map.w || y >= map.h ? T.TREE : map.t[y * map.w + x]);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const tt = at(x, y), h = hash(x, y, 3);
      if (tt === T.TREE) {
        // trees standing just south of open ground are kept low, so they never hide who walks there
        const big = hash(x, y, 5), front = at(x, y - 1) < T.TREE || at(x, y - 1) === T.FLOWER, front2 = !front && (at(x, y - 2) < T.TREE || at(x, y - 2) === T.FLOWER);
        if (front && h < 0.35) { this.stand(b.rock, x + (h - 0.2) * 0.6, 0, y + 0.1, 0.7 + big * 0.2, 0xffffff, 0, big > 0.5 ? 1 : -1); continue; }
        const sc = (front ? 0.46 : front2 ? 0.6 : 0.72) + big * 0.2, name = b.tree === 'tree' && h > 0.55 ? 'tree2' : b.tree;
        this.stand(name, x + (h - 0.5) * 0.5, 0, y + (big - 0.5) * 0.4, sc, 0xffffff, 0, h > 0.5 ? 1 : -1);
      }
      else if (tt === T.ROCK) this.stand(b.rock, x, 0, y + 0.2, 0.8 + h * 0.25, 0xffffff, 0, h > 0.5 ? 1 : -1);
      else if (tt === T.TALL) { const sw = 1 + 0.06 * Math.sin(t * 2.2 + x * 1.7 + y), near = Math.abs(x - s.px) < 0.8 && Math.abs(y - s.py) < 0.8 ? 0.85 + 0.15 * Math.sin(t * 18) : 1; M.spr(h > 0.5 ? 'tuft' : 'tuft2', x - 0.22, 0, y - 0.15, 0.8, tallC, 0, 1, sw * near); M.spr(h > 0.5 ? 'tuft2' : 'tuft', x + 0.24, 0, y + 0.3, 0.8, tallC, 0, -1, sw); }
      else if (tt === T.FLOWER) this.stand('flower' + Math.floor(h * 3), x + (h - 0.5) * 0.4, 0, y + 0.1, 1);
    }
    // where you tapped
    if (s.target) { A.add('ringthin', s.target.x, 0.06, s.target.y, 0.7 + 0.1 * s.beat, 0.7 + 0.1 * s.beat, 0xffffff, 0.8, t * 2, 1); }
    for (const e of s.ents) {
      const ex = e.dx ?? e.x, ey = e.dy ?? e.y; if (Math.abs(ex - cx) > 11 || ey < cz - 15 || ey > cz + 10) continue;
      if (e.kind === 'pack') {
        if (e.done) continue;
        // what it is up to: walking, nosing along the ground, grazing (head down, then up to chew), or just standing
        const live = (ph, sniff) => { const tt = t + ph; if (e.near) return { bob: Math.abs(Math.sin(tt * 7)) * 0.06 };
          if (!e.still) return sniff ? { pose: 'eat', bob: Math.abs(Math.sin(tt * 9)) * 0.02 } : { pose: stride(tt, 6), bob: Math.abs(Math.sin(tt * 9.4)) * 0.04 };
          if (e.act === 'eat') { const k = tt % 3.4; return k < 2.5 ? { pose: 'eat', sy: 1 + 0.035 * Math.sin(tt * 11) } : { sy: 1 + 0.03 * Math.sin(tt * 13) }; }
          return { sy: 1 + 0.02 * Math.sin(tt * 2.4) }; };
        this.mon(e.frame, ex, 0, ey, e.alpha ? 1.25 : 1, { ...live(e.id * 1.7, e.sniff), flip: e.flip || 1 });
        if (e.frame2) this.mon(e.frame2, ex - 0.55 * (e.flip || 1), 0, ey - 0.35, 0.8, { ...live(e.id + 1.3, false), flip: e.flip || 1 });
        A.add('glow', ex, 0.05, ey, 2.2, 2.2, e.alpha ? 0xffd24d : ELEM[e.elem].c, (e.alpha ? 0.4 : 0.22) + 0.1 * s.beat, 0, 1);
        if (e.near) M.spr('g_bang', ex, 1.5 + 0.1 * Math.sin(t * 8), ey, 0.9, 0xffe14d);
        if (e.shiny) for (let k = 0; k < 2; k++) { const a = t * 2.2 + k * 3.1; A.add('spark', ex + Math.cos(a) * 0.45, 0.6 + 0.3 * Math.sin(a * 1.7), ey + 0.02, 0.26, 0.26, 0xffb0e8, 0.6 + 0.6 * Math.abs(Math.sin(t * 5 + k))); }
      } else if (e.kind === 'rival') {
        this.person(`npc${e.look % 4}_${1 + (e.look % 6)}`, ex, 0, ey, 1, { a: e.done ? -0.7 : 0, pose: e.alert ? 'cmd' : null, flip: s.px < ex ? -1 : 1, sy: e.done ? 1 : 1 + 0.012 * Math.sin(t * 3 + e.id) });
        if (!e.done) { M.spr('g_bang', ex, 1.55 + (e.alert ? 0.2 * Math.abs(Math.sin(t * 12)) : 0.06 * Math.sin(t * 4)), ey, e.alert ? 1.2 : 0.8, 0xff5c7a); A.add('glow', ex, 0.05, ey, 2, 2, 0xff5c7a, 0.2 + 0.1 * s.beat, 0, 1); }
      } else if (e.kind === 'chest') { this.stand(e.done ? 'chest_open' : 'chest', ex, 0, ey, 1); if (!e.done) { A.add('glow', ex, -0.2, ey, 2.2, 2.2, 0xffcd75, 0.4 + 0.2 * Math.sin(t * 5)); A.add('ringthin', ex, 0.06, ey, 1.5, 1.5, 0xffcd75, 0.6, t, 1); } }
      else if (e.kind === 'camp') { this.stand('tent', ex, 0, ey - 0.3, 1.0); M.spr('fire', ex + 1.2, 0, ey + 0.5, 1 + 0.08 * Math.sin(t * 14), 0xffffff, 0, 1, 1 + 0.12 * Math.sin(t * 17)); A.add('glow', ex + 1.2, -0.3, ey + 0.5, 3 + 0.3 * Math.sin(t * 11), 3 + 0.3 * Math.sin(t * 11), 0xff9a4d, 0.55); if (Math.random() < 0.2) this.parts.push({ x: ex + 1.2, y: 0.6, z: ey + 0.5, vx: (Math.random() - 0.5) * 0.4, vy: 1.4, vz: 0, life: 0.6, max: 0.6, color: 0xffb04d, size: 0.1, grav: 0 }); }
      else if (e.kind === 'shrine') { this.stand('shrine', ex, 0, ey, 1.1, 0xffffff, e.done ? -0.6 : 0); if (!e.done) { A.add('glow', ex, 0.2, ey, 2.6, 3.4, 0x9af4ff, 0.4 + 0.2 * s.beat); A.add('ringthin', ex, 0.06, ey, 1.8 + 0.2 * s.beat, 1.8 + 0.2 * s.beat, 0x9af4ff, 0.7, -t, 1); } }
      else if (e.kind === 'warden') {
        this.stand('gate', ex, 0, ey - 0.6, 1.25);
        if (e.done) { for (let k = 0; k < 3; k++) A.add('ring', ex, 0.5 + k * 0.5, ey - 0.55, 1.5 - k * 0.3, 1.5 - k * 0.3, b.acc, 0.9, t * (2 + k), 0); A.add('glow', ex, 0, ey - 0.5, 3.4, 4.4, b.acc, 0.7 + 0.2 * s.beat); }
        else { this.person('npc2_6', ex, 0, ey + 0.4, 1.15, { sy: 1 + 0.012 * Math.sin(t * 2.6) }); A.add('glow', ex, 0, ey + 0.4, 2.6, 2.6, 0xffd24d, 0.3 + 0.15 * s.beat, 0, 1); if (e.frame) this.mon(e.frame, ex + 1.1, 0, ey + 0.5, 1.2, { bob: Math.abs(Math.sin(t * 3)) * 0.06 }); }
      }
    }
    // your partner trots behind you
    const f = s.follower; if (f && f.frame) { const rest = t - (f.since || 0), nose = !f.moving && rest > 2.5 && (rest - 2.5) % 7 < 2.6;    // left waiting, it puts its nose to the ground now and then
      this.mon(f.frame, f.x, 0, f.y, 0.9, { pose: f.moving ? stride(t, 8) : nose ? 'eat' : null, bob: f.moving ? Math.abs(Math.sin(t * 12.6)) * 0.05 : 0, sy: nose ? 1 + 0.03 * Math.sin(t * 11) : 1, flip: f.flip }); }
    // you: walking steps through its frames, and going up the screen shows your back
    this.person(`npc0_${s.look || 0}`, s.px, s.moving ? Math.abs(Math.sin(t * 12.6)) * 0.03 : 0, s.py, 1, { pose: s.moving ? stride(t, 8, s.away) : s.away ? 'b' : null, flip: s.face || 1, sy: s.moving ? 1 : 1 + 0.012 * Math.sin(t * 3) });
    A.add('glow', s.px, 0.05, s.py, 2.6, 2.6, b.acc, 0.12 + 0.08 * s.beat, 0, 1);
    this.motes(cx, cz, 18, 20, 30);
    this.drawFx(dt); this.finish();
  }

  // ---------- the battle board ----------
  // v: { units: [{ frame, x, z, team, hp, shield, mana, star, size, flip, flash, lunge, cast, stun, burn, chill, boss, ghost, dead, elem }], bench: [{ frame, x, z, star, size }],
  //      hover: [c, r] | null, cells: 'mine' | null, drag: { frame, x, z, size } | null, beat, drop, cap: [n, max] }
  // Frame the board between the two side columns of the HUD (side = the share of the width they take) with room below for the bench.
  boardCam(side = 0.3, benchRows = 1) { const halfW = (COLS * HEX_W / 2 + 0.55) / Math.max(0.35, 1 - side), extra = (benchRows - 1) * 0.45; return { dist: this.camDist(halfW, 4.5 + extra), tilt: 0.9, cz: 1.05 + extra }; }
  drawBattle(v, dt) {
    const snap = this.mode !== 'battle'; this.mode = 'battle'; this.gu.uFlat.value = 1; this.final.uniforms.uVig.value = 0.7;
    const c = this.boardCam(v.side, v.bench && v.benchN > 9 && v.bench.length > 9 ? 2 : 1); this.fog(11, 18);
    this.begin(dt, 0, c.cz, c.dist, c.tilt, v.beat, v.drop, snap); this.ground.position.y = -SLAB;
    const M = this.main, A = this.add, b = this.B, t = this.t, hexS = HEX_W * 0.95 / 0.8;
    // the board
    for (let r = 0; r < ROWS; r++) for (let cc = 0; cc < COLS; cc++) {
      const x = cellX(cc, r), z = cellZ(r), mine = r >= HALF, hov = v.hover && v.hover[0] === cc && v.hover[1] === r;
      const base = mine ? 0x24384a : 0x4a2a36, alt = (cc + r) % 2 ? 0.92 : 1.06, col = new THREE.Color(base).multiplyScalar(alt * (hov ? 1.9 : 1) * (v.cells === 'mine' && mine ? 1.35 : 1)).getHex();
      this.blocks.add(x, 0, z, HEX_W * 0.475, SLAB, col);
      A.add('hexline', x, 0.05, z, hexS, hexS, mine ? 0x5aa2ff : 0xff6b8a, (hov ? 1.2 : 0.16) + 0.07 * v.beat + (v.cells === 'mine' && mine ? 0.3 : 0), 0, 1);
    }
    // scenery ring so the board sits somewhere
    for (let k = 0; k < 30; k++) { const a = k / 30 * TAU, rr = 6.2 + hash(k, 9) * 2.5, x = Math.cos(a) * rr * 0.8, z = Math.sin(a) * rr * 1.15 - 0.3; if (z > 2.5 && Math.abs(x) < 4.6) continue; const h = hash(k, 4); this.base = -SLAB; this.stand(h > 0.8 ? b.rock : b.tree === 'tree' && h > 0.4 ? 'tree2' : b.tree, x, 0, z, 0.7 + h * 0.3, 0xffffff, 0, h > 0.5 ? 1 : -1); this.base = 0; }
    // bench strip
    if (v.bench) { for (let i = 0; i < v.benchN; i++) { const q = v.benchPos(i); this.blocks.add(q.x, 0, q.z, 0.38, SLAB, i < v.bench.length ? 0x34425e : 0x222b3c); } for (const u of v.bench) if (!u.hidden) {
      // the bench is a shelf, not the field: size is played down to what a slot allows, and stars are pinned to the slot's front edge instead
      this.mon(u.frame, u.x, 0, u.z, u.size * 0.95 / Math.sqrt(u.grow || 1), { bob: 0, shade: 0.3 });
      for (let k = 0; k < u.star; k++) this.main.spr('g_star', u.x + (k - (u.star - 1) / 2) * 0.21, 0.04 * this.upY, u.z + 0.36 + 0.04 * this.upZ, 0.34, u.star === 3 ? 0xffd24d : u.star === 2 ? 0xdfe8f2 : 0xb08a5a);
      if (u.cls) { const bx = u.x - 0.33, by = 0.2, bz = u.z + 0.24; this.main.add('px', bx, by - 0.03, bz + 0.012, 0.32, 0.32, 0x0d0b1a); this.main.spr(CLASS[u.cls].icon, bx, by, bz + 0.014, 0.44, u.feral ? 0x8a86a6 : CLASS[u.cls].c); }
    } }
    for (const u of v.units) this.unit(u, v);
    for (const l of v.lands || []) { const c = l.team === 1 ? 0xff3355 : 0x5aa2ff, k = 0.8 + 0.08 * Math.sin(t * 6); A.add('ringthin', l.x, 0.075, l.z, k, k, c, 1.3, t * 2, 1); M.spr('c_stalker', l.x, 0.28 + 0.06 * Math.sin(t * 5), l.z, 0.55, c); }
    if (v.drag) { const d = v.drag; A.add('glow', d.x, 0, d.z, 1.6, 1.6, 0xffffff, 0.5, 0, 1); this.mon(d.frame, d.x, 0.35, d.z, d.size * 1.35, { shade: 0.42 }); }
    if (v.mark) { const k = 1.5 + 0.12 * Math.sin(t * 8); A.add('ringthin', v.mark.x, 0.07, v.mark.z, k, k, 0xff3355, 1.4, t * 3, 1); A.add('ringthin', v.mark.x, 0.08, v.mark.z, k * 0.7, k * 0.7, 0xffffff, 0.8, -t * 3, 1); const mt = v.mark.top || 1.6; M.spr('g_bang', v.mark.x, mt * this.upY, v.mark.z + mt * this.upZ + 0.02, 0.8, 0xff3355); }
    this.motes(0, 0, 14, 12, 22);
    this.drawFx(dt); this.finish();
  }
  unit(u, v) {
    const M = this.main, A = this.add, t = this.t; if (u.dead) return;
    const f = this.frames[u.frame]; if (!f) return;
    // A little under life size, so that a full board is not a crowd. Before the fight everyone faces you; once it begins
    // your side turns to face the enemy, and you watch its backs (u.back), until it is over.
    const size = u.size * 0.9, lx = u.lunge ? u.lunge * 0.07 * u.flip : 0, lz = u.lunge && u.hp != null ? u.lunge * (u.team === 0 ? -0.06 : 0.06) : 0, cast = u.cast ? 0.12 * Math.sin(u.cast * 0.6) + 0.12 : 0;
    const pose = u.lunge || u.cast ? (u.back ? 'batk' : 'atk') : u.moving ? stride(t + u.x, 9, u.back) : u.back ? 'b' : null;
    let col = 0xffffff; if (u.stun) col = 0xa8dcff; else if (u.chill) col = 0xb8e0ff; else if (u.burn) col = 0xffc8a0; if (u.dim) col = 0x4a4860;
    if (u.star >= 3 || u.boss) A.add('glow', u.x, 0.05, u.z, 2 * size, 2 * size, u.boss ? 0xff5c7a : ELEM[u.elem].c, 0.25 + 0.12 * v.beat, 0, 1);
    A.add('ringthin', u.x, 0.06, u.z, 0.95 * size, 0.95 * size, u.team === 0 ? 0x5aa2ff : 0xff6b8a, 0.5, 0, 1);
    // while a trait is being looked at, the creatures that carry it are ringed in its colour and the rest stand back
    if (u.lit) { const k = 1.2 * size + 0.07 * Math.sin(t * 6); A.add('ringthin', u.x, 0.07, u.z, k, k, u.lit, 1.6, 0, 1); A.add('glow', u.x, 0.05, u.z, 1.9 * size, 1.9 * size, u.lit, 0.55, 0, 1); }
    const top = this.mon(u.frame, u.x + lx, cast, u.z + lz, size, { pose, shade: 0.42, col, flash: u.flash ? 0.45 : u.ghost ? -0.5 : 0, flip: u.flip, bob: u.idle ? 0.03 * Math.sin(t * 3 + u.x * 3) : 0, sy: 1 + (u.cast ? 0.08 : 0.025 * Math.sin(t * 4 + u.z * 2 + u.x)) });
    // its class, on a plate at its feet: the one thing its looks cannot tell you. Grey for a Feral creature, whose class is no trait.
    if (u.cls && !u.ghost) { const bx = u.x - 0.34 * Math.min(1.25, size), by = 0.2, bz = u.z + 0.3; M.add('px', bx, by - 0.03, bz + 0.012, 0.36, 0.36, u.dim ? 0x08070f : 0x0d0b1a); M.spr(CLASS[u.cls].icon, bx, by, bz + 0.014, 0.5, u.dim ? 0x4a4860 : u.feral ? 0x8a86a6 : CLASS[u.cls].c); }
    // things shown over its head sit where the sprite's top is on the screen (it leans back toward the camera), not straight above its feet
    const y0 = this.monY, Y = k => y0 + k * this.upY, Z = k => u.z + k * this.upZ;
    if (u.cast) A.add('glow', u.x, 0.2, u.z, 2.2 * size, 2.6 * size, ELEM[u.elem].c, 0.42);
    if (u.shiny) for (let k = 0; k < 2; k++) { const a = t * 2.2 + k * 3.1 + u.x; A.add('spark', u.x + Math.cos(a) * 0.42 * size, 0.5 + 0.35 * Math.sin(a * 1.7) + 0.3 * size, u.z + 0.02, 0.26, 0.26, 0xffb0e8, 0.6 + 0.6 * Math.abs(Math.sin(t * 5 + k))); }
    if (u.stun) for (let k = 0; k < 3; k++) { const a = t * 6 + k * TAU / 3; A.add('spark', u.x + Math.cos(a) * 0.35, Y(top + 0.05), Z(top + 0.05) + 0.02, 0.22, 0.22, 0xfff7a8, 0.9); }
    if (u.burn && Math.random() < 0.15) this.parts.push({ x: u.x + (Math.random() - 0.5) * 0.4, y: 0.6, z: u.z, vx: 0, vy: 1.6, vz: 0, life: 0.3, max: 0.3, color: 0xff7a3d, size: 0.14, grav: 0 });
    if (u.hp == null) {
      // before the fight: what it holds, and (while you carry a creature) whether that creature beats it. Its stars are its size.
      const gt = top + 0.1, gy = Y(gt), gz = Z(gt); (u.gear || []).forEach((it, k, a) => { const gx = u.x + (k - (a.length - 1) / 2) * 0.38; M.add('px', gx, gy - 0.03, gz + 0.012, 0.35, 0.35, 0x0d0b1a); if (it.icons.length > 1) { M.spr(it.icons[0], gx - 0.07, gy + 0.05, gz + 0.014, 0.34, it.c); M.spr(it.icons[1], gx + 0.07, gy - 0.05, gz + 0.015, 0.34, it.c); } else M.spr(it.icons[0], gx, gy, gz + 0.014, 0.5, it.c); });
      if (u.hint) { const c = u.hint > 0 ? 0x6fe07a : 0xff5c7a, k = 1.25 * size + 0.08 * Math.sin(t * 7); A.add('ringthin', u.x, 0.07, u.z, k, k, c, 1.5, 0, 1); A.add('glow', u.x, 0.05, u.z, 1.8 * size, 1.8 * size, c, 0.5, 0, 1); }
      return;
    }
    // bars: health (with shield) and mana
    const bw = 0.82 * Math.min(1.4, size), by = Y(top + 0.1), bz = Z(top + 0.1), hp = Math.max(0, Math.min(1, u.hp)), shd = Math.min(1 - hp + 0.3, u.shield || 0);
    M.add('px', u.x, by - 0.02, bz + 0.01, bw + 0.06, 0.2, 0x0d0b1a);
    if (hp > 0) M.add('px', u.x - bw / 2 + bw * hp / 2, by, bz + 0.012, bw * hp, 0.1, u.team === 0 ? 0x6fe07a : 0xff5c7a);
    if (shd > 0) M.add('px', u.x - bw / 2 + bw * Math.min(1, hp) - (hp + shd > 1 ? bw * (hp + shd - 1) : 0) + bw * shd / 2, by, bz + 0.013, bw * shd, 0.1, 0xf4f4f4);
    if (u.mana > 0) M.add('px', u.x - bw / 2 + bw * Math.min(1, u.mana) / 2, by + 0.11, bz + 0.012, bw * Math.min(1, u.mana), 0.045, u.mana >= 1 ? 0xffffff : 0x5aa2ff);
  }

  // ---------- title backdrop: a parade through the first wood ----------
  drawTitle(dt, frames) {
    const snap = this.mode !== 'title'; this.mode = 'title'; this.gu.uFlat.value = 1; this.final.uniforms.uVig.value = 0.75;
    const t = this.t, beat = Math.pow(1 - (t * 2) % 1, 3); this.fog(7, 13);
    const land = this.cam.aspect > 1; this.begin(dt, t * 0.9 + (land ? 1.5 : 0), land ? -1.5 : 0.2, this.camDist(4.2, land ? 4.6 : 5.4), 0.8, beat, false, snap);
    const cx = this.camPos.x, M = this.main, b = this.B;
    for (let i = -14; i <= 14; i++) { const x0 = Math.round(cx) + i; for (const row of [-2.6, -3.5, -4.5, -5.6, 2.9, 3.9]) { const h = hash(x0, row * 10, 2); if (h > (row < 0 ? 0.8 : 0.5)) continue; this.stand(h > 0.3 ? 'tree2' : b.tree, x0 + h, 0, row + h * 0.5, (row > 0 ? 0.55 : 0.75) + h * 0.4, 0xffffff, 0, h > 0.3 ? 1 : -1); } const h2 = hash(x0, 77); if (h2 > 0.6) this.stand('flower' + Math.floor(h2 * 30 % 3), x0, 0, (h2 - 0.8) * 9); if (h2 < 0.12) M.spr('tuft', x0, 0, 1.6 - h2 * 20, 0.8, 0x3f9a4a); }
    this.person('npc0_0', cx + 2.4, Math.abs(Math.sin(t * 12.6)) * 0.03, 0, 1.1, { pose: stride(t, 8) });
    frames.forEach((f, i) => this.mon(f, cx + 1.1 - i * 1.25, 0, (i % 2 ? 0.5 : -0.45), 1.05, { pose: stride(t + i * 0.37, 8), bob: Math.abs(Math.sin((t + i * 0.37) * 12.6)) * 0.05 }));
    this.add.add('glow', cx + 2.4, 0.05, 0, 3, 3, b.acc, 0.2 + 0.1 * beat, 0, 1);
    this.motes(cx, 0, 16, 10, 26); this.drawFx(dt); this.finish();
  }
}
