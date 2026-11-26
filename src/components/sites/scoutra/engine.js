/*
 * Scoutra AI — scroll story engine, adapted from the Plastic Human engine.
 * Ported from the inline module script of https://plastichuman.org/ (© 2026 Bohdan Ratiiev) so the clone renders
 * the same shaders, layout maths and timings. Changes from the source: npm imports instead of CDN globals, asset
 * paths under /sites/plastichuman, an AbortSignal that tears everything down when the React page unmounts, and
 * React-owned nodes hidden rather than detached.
 */
/* eslint-disable */
import * as THREE from "three";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { SCENES as STORY, FIN_A, FIN_B, BRAND, STRAPLINE } from "./content";
import { buildFormation } from "./formations";


export async function startScoutra(signal) {
const onAbort = (fn) => signal.addEventListener("abort", fn, { once: true });
// every window-level listener of the story ends with the page
const addEventListener = (type, fn, opts) => window.addEventListener(type, fn, { ...(typeof opts === "object" ? opts : { capture: !!opts }), signal });
const removeEventListener = (type, fn, opts) => window.removeEventListener(type, fn, opts);
  gsap.registerPlugin(ScrollTrigger);
  gsap.ticker.lagSmoothing(0);
  
  // smooth, inertial scrolling — no jumps, no snapping
  // "reduce motion" in the system settings: no inertial scrolling, no ambient drift, sway, water or tearing —
  // scenes still change with the scroll, but only as far and as fast as the reader scrolls
  const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const lenis = new Lenis({ lerp: 0.06, wheelMultiplier: 0.8, smoothWheel: !REDUCED });
  lenis.on("scroll", ScrollTrigger.update);
  const lenisTick = (t) => lenis.raf(t * 1000);
  gsap.ticker.add(lenisTick);
  onAbort(() => { gsap.ticker.remove(lenisTick); lenis.destroy(); document.documentElement.classList.remove("lenis", "lenis-smooth", "lenis-stopped", "lenis-scrolling"); });   // leaving for another route: no scroll classes left behind
  
  const MOBILE = innerWidth < 700;
  // no GPU (WebGL emulated on the CPU): a light version — fewer particles, low resolution, ~15 fps, no water simulation
  const SOFT = !!window.PH_SOFT || (() => { try { const g = document.createElement("canvas").getContext("webgl2"), d = g.getExtension("WEBGL_debug_renderer_info");
    const r = /swiftshader|llvmpipe|software|basic render/i.test(g.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : g.RENDERER)); g.getExtension("WEBGL_lose_context")?.loseContext(); return r; } catch (e) { return false; } })();
  // [readability] 1.5× the particles, each carrying 1/1.5 of the ink (NK): every shape keeps its weight, but its density is
  // smoother, so thin lines print as strokes instead of beads and edges stop fraying (the GPU cost is negligible)
  const N = SOFT ? 2500 : MOBILE ? 9000 : 13500;
  const NK = SOFT ? 1 : (MOBILE ? 6000 : 9000) / N, SQK = Math.sqrt(NK);
  // 1.5× the particles at the same fill cost: soft shapes get sprites with NK of the area at full ink (finer grain, same
  // ink, same GPU fill as before); line diagrams keep their sprite size (strokes must overlap) and take NK of the ink instead
  const R = Math.random;
  const TAU = Math.PI * 2;
  
  /* ---------- shape helpers ---------- */
  const dir = () => { const u = R() * 2 - 1, t = R() * TAU, s = Math.sqrt(1 - u * u); return [s * Math.cos(t), u, s * Math.sin(t)]; };
  function globe() {
    if (R() < 0.75) {
      const d = dir(), lat = Math.round(Math.asin(d[1]) * 26) / 26, c = Math.cos(lat), lon = Math.atan2(d[2], d[0]);
      return [c * Math.cos(lon) * 0.82, Math.sin(lat) * 0.82, c * Math.sin(lon) * 0.82];
    }
    const t = R() * TAU, r = 1.12 + (R() + R() + R()) * 0.13, y = (R() - 0.5) * 0.05, tilt = 0.38;
    const x = Math.cos(t) * r, z = Math.sin(t) * r;
    return [x, y * Math.cos(tilt) - z * Math.sin(tilt), y * Math.sin(tilt) + z * Math.cos(tilt)];
  }
  
  // Scoutra: procedural football formations (formations.ts) — a footballer, film strips, a single-camera pitch, tracks,
  // a pass, track lanes, a reconstruction frame, clips, an identity track and the full pitch. Per-point marks print as holes.
  const FORM_IDS = ["player", "timeline", "footage", "tracking", "pass", "attribution", "evidence", "clips", "identity", "pitch"];
  const FORMS = FORM_IDS.map((id) => buildFormation(id, N));
  const shapes = FORMS.map((f) => f.pos), marks = FORMS.map((f) => f.mark);
  const SHAPE_W = FORMS.map((f) => f.w), SHAPE_H = FORMS.map((f) => f.h), SHAPE_GAIN = FORMS.map((f) => f.gain);
  const FLAT = FORMS.map((f) => !f.depth);   // diagrams stay square to the screen (their labels are drawn at fixed points)
  window.PH_LOAD?.add(0.6);
  
  /* ---------- content ----------
     Two colours only. Even scenes: white ground, blue object. Odd scenes: blue ground, white object.
     Type is XOR'd onto whatever is under it, so it always reads and inverts where it crosses the object. */
  const BLUE_HEX = "#1f3cff";
  const blueGround = (i) => i % 2 === 1;
  const BRAIN_SHAPE = 4;   // SCENES' "Brain" shape index
  const DISP_SWAP = Math.sin(Math.PI * 0.104);   // the morph's scatter at the swap (f = 0.5, mT = ss(0.4, 0.9, 0.5))
  const SCENES = STORY.map((s) => ({ ...s, plastic: s.plastic ?? 0, shape: s.formation == null ? null : FORM_IDS.indexOf(s.formation), tags: [] }));   // no random specks unless a scene asks for them
  { // finale: the last specks wash out of the player as the wordmark takes over; the last page holds longer on phones
    const fin = SCENES.find((s) => s.kind === "finale"), p0 = fin.plastic ?? 0.03;
    Object.defineProperty(fin, "plastic", { get() { return p0 * (1 - finaleProg); } });
    const out = SCENES.find((s) => s.kind === "outro");
    out.hold = innerWidth < 700 || innerWidth / innerHeight < 0.9 ? 2.2 : 0.8;
  }
  // your dose — Cox et al., ES&T 2019: food 39–52k/yr, with air 74–121k/yr; bottled-only water +90k/yr vs tap +4k/yr
  const DOSE = { food: 45500, air: 52000, bottled: 90000, tap: 4000 };
  let humanMorph = 0, doseWater = "bottled", doseShown = DOSE.food + DOSE.air + DOSE.bottled, finaleProg = 0;
  // tablets upright: a large object, the figure and copy laid over its lower half (the XOR keeps them readable)
  const TABLET_ZONES = [[0.06, 0.1, 0.88, 0.8], [0.05, 0.56, 0.9, 0.17], [0.05, 0.76, 0.62, 0.13], [0.05, 0.9, 0.9, 0.06]];
  const MOBILE_ZONES = [[0.1, 0.12, 0.8, 0.42], [0.05, 0.55, 0.9, 0.14], [0.05, 0.72, 0.9, 0.16], [0.05, 0.88, 0.9, 0.08]];
  const S = SCENES.length;
  const FINALE = SCENES.findIndex((s) => s.kind === "finale");
  const HOLDS = SCENES.map((s) => s.hold ?? 0.35);
  const TOTAL = HOLDS.reduce((a, b) => a + b, 0) + (S - 1);
  document.getElementById("scroll").style.height = `${Math.round(TOTAL * 110 + 100)}vh`;
  // progress 0..1 → transition k→k+1 at f, plus how far we are through the hold of each side
  function mapProgress(p) {
    let x = p * TOTAL;
    for (let i = 0; i < S; i++) {
      if (i === S - 1) return { k: S - 2, f: 1, ha: 1, hb: Math.min(x / HOLDS[i], 1) };
      if (x <= HOLDS[i]) return { k: i, f: 0, ha: x / HOLDS[i], hb: 0 };
      x -= HOLDS[i];
      if (x <= 1) return { k: i, f: x, ha: 1, hb: 0 };
      x -= 1;
    }
  }
  // (the accessible text version of every scene is rendered by React from the same content)
  
  /* ---------- renderer & helpers ---------- */
  const canvas = document.getElementById("gl");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance" });
  const PR_PIN = +new URLSearchParams(location.search).get("pr") || 0;   // ?pr=1 / 1.5 / 2 pins the pixel ratio and turns the auto step-down off
  renderer.setPixelRatio(PR_PIN || (SOFT ? 0.5 : Math.min(devicePixelRatio, innerWidth < 700 ? 1.5 : 2)));   // full retina on desktop: small type must stay sharp
  renderer.setSize(innerWidth, innerHeight);
  renderer.autoClear = false;
  onAbort(() => { renderer.dispose(); renderer.forceContextLoss(); });
  let W = innerWidth, H = innerHeight;
  /* responsive: the layout lives in a safe frame no wider than 2.1:1 (ultrawide screens get it centred, the ink still fills
     the whole screen), and small type scales with the frame — ×1 at 1440×900 up to ×1.5 on large displays */
  const MAX_ASPECT = 2.1;
  let FX = 0, FW = W, U = 1, COMPACT = false, TABLET = false, GUT = 28, IN = 12;
  function frameCalc() {
    // phones, and any screen held upright (tablets in portrait), get the stacked one-column layout; its type scales
    // from ×1 on a phone up to ×1.6 on a large tablet
    COMPACT = W < 700 || W / H < 0.9;
    TABLET = COMPACT && W >= 700;
    FW = W / H > MAX_ASPECT ? Math.round(H * MAX_ASPECT) : W;
    FX = Math.round((W - FW) / 2);
    U = COMPACT ? Math.min(1.6, Math.max(1, Math.min(W / 400, H / 860)))
      : Math.min(1.5, Math.max(1, Math.min(FW / 1440, H / 900)));
    GUT = W < 700 ? 10 : COMPACT ? 24 : 28 * U; IN = COMPACT ? 0 : 12;   // side gutter; the extra inset of type inside its zone
    document.documentElement.style.setProperty("--gut", GUT + "px");
    document.documentElement.style.setProperty("--fx", FX + "px");
    document.documentElement.style.setProperty("--u", U.toFixed(3));
  }
  frameCalc();
  let PR = renderer.getPixelRatio();
  const PR_MAX = PR;                                                     // what the page started with; a step down can come back up to it
  const gl0 = renderer.getContext();
  
  const rtOpts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const fbo = (w, h) => new THREE.WebGLRenderTarget(w, h, rtOpts);
  const dfbo = (w, h) => {
    let a = fbo(w, h), b = fbo(w, h);
    return { get read() { return a; }, get write() { return b; }, swap() { [a, b] = [b, a]; }, texel: new THREE.Vector2(1 / w, 1 / h),
             setSize(w2, h2) { a.setSize(w2, h2); b.setSize(w2, h2); this.texel.set(1 / w2, 1 / h2); } };
  };
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const quadScene = new THREE.Scene(); quadScene.add(quadMesh);
  function pass(mat, target) { quadMesh.material = mat; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); }
  const QUAD_VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
  const NB_VS = `uniform vec2 texelSize; varying vec2 vUv, vL, vR, vT, vB;
    void main(){ vUv = uv; vL = vUv - vec2(texelSize.x, 0.); vR = vUv + vec2(texelSize.x, 0.);
      vT = vUv + vec2(0., texelSize.y); vB = vUv - vec2(0., texelSize.y); gl_Position = vec4(position.xy, 0., 1.); }`;
  const sh = (fs, uniforms, vs = QUAD_VS) => new THREE.ShaderMaterial({ uniforms, vertexShader: vs, fragmentShader: fs, depthTest: false, depthWrite: false });
  const NOISE = `
    vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
    vec2 mod289(vec2 x){return x-floor(x*(1./289.))*289.;}
    vec3 permute(vec3 x){return mod289(((x*34.)+1.)*x);}
    float snoise(vec2 v){
      const vec4 C=vec4(.211324865405187,.366025403784439,-.577350269189626,.024390243902439);
      vec2 i=floor(v+dot(v,C.yy)); vec2 x0=v-i+dot(i,C.xx);
      vec2 i1=(x0.x>x0.y)?vec2(1.,0.):vec2(0.,1.);
      vec4 x12=x0.xyxy+C.xxzz; x12.xy-=i1; i=mod289(i);
      vec3 p=permute(permute(i.y+vec3(0.,i1.y,1.))+i.x+vec3(0.,i1.x,1.));
      vec3 m=max(.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.); m=m*m; m=m*m;
      vec3 x=2.*fract(p*C.www)-1.; vec3 h=abs(x)-.5; vec3 ox=floor(x+.5); vec3 a0=x-ox;
      m*=1.79284291400159-.85373472095314*(a0*a0+h*h);
      vec3 g; g.x=a0.x*x0.x+h.x*x0.y; g.yz=a0.yz*x12.xz+h.yz*x12.yw; return 130.*dot(m,g);
    }`;
  
  /* ---------- 1. water: a GPU velocity field (stable fluids) that ripples the ink fronts; mouse and scroll stir it ---------- */
  const res = (r) => { const a = W / H > 1 ? W / H : H / W; const lo = Math.round(r), hi = Math.round(r * a); return W > H ? [hi, lo] : [lo, hi]; };
  const [sw, shh] = res(128);
  const velocity = dfbo(sw, shh), pressure = dfbo(sw, shh);
  const divergenceRT = fbo(sw, shh), curlRT = fbo(sw, shh);
  const simTexel = velocity.texel;
  const advectMat = sh(`
    uniform sampler2D uVelocity, uSource; uniform vec2 texelSize; uniform float dt, dissipation; varying vec2 vUv;
    void main(){ vec2 c = vUv - dt * texture2D(uVelocity, vUv).xy * texelSize;
      gl_FragColor = texture2D(uSource, c) / (1. + dissipation * dt); }`,
    { uVelocity: { value: null }, uSource: { value: null }, texelSize: { value: simTexel }, dt: { value: 0 }, dissipation: { value: 0 } });
  const divergenceMat = sh(`
    uniform sampler2D uVelocity; varying vec2 vUv, vL, vR, vT, vB;
    void main(){
      float L = texture2D(uVelocity, vL).x, R = texture2D(uVelocity, vR).x, T = texture2D(uVelocity, vT).y, B = texture2D(uVelocity, vB).y;
      vec2 C = texture2D(uVelocity, vUv).xy;
      if (vL.x < 0.) L = -C.x; if (vR.x > 1.) R = -C.x; if (vT.y > 1.) T = -C.y; if (vB.y < 0.) B = -C.y;
      gl_FragColor = vec4(.5 * (R - L + T - B), 0., 0., 1.); }`, { uVelocity: { value: null }, texelSize: { value: simTexel } }, NB_VS);
  const curlMat = sh(`
    uniform sampler2D uVelocity; varying vec2 vUv, vL, vR, vT, vB;
    void main(){ float L = texture2D(uVelocity, vL).y, R = texture2D(uVelocity, vR).y, T = texture2D(uVelocity, vT).x, B = texture2D(uVelocity, vB).x;
      gl_FragColor = vec4(.5 * (R - L - T + B), 0., 0., 1.); }`, { uVelocity: { value: null }, texelSize: { value: simTexel } }, NB_VS);
  const vorticityMat = sh(`
    uniform sampler2D uVelocity, uCurl; uniform float curl, dt; varying vec2 vUv, vL, vR, vT, vB;
    void main(){
      float L = texture2D(uCurl, vL).x, R = texture2D(uCurl, vR).x, T = texture2D(uCurl, vT).x, B = texture2D(uCurl, vB).x, C = texture2D(uCurl, vUv).x;
      vec2 f = .5 * vec2(abs(T) - abs(B), abs(R) - abs(L)); f /= length(f) + .0001; f *= curl * C; f.y *= -1.;
      vec2 v = texture2D(uVelocity, vUv).xy + f * dt;
      gl_FragColor = vec4(clamp(v, -1000., 1000.), 0., 1.); }`,
    { uVelocity: { value: null }, uCurl: { value: null }, curl: { value: 9 }, dt: { value: 0 }, texelSize: { value: simTexel } }, NB_VS);
  const pressureMat = sh(`
    uniform sampler2D uPressure, uDivergence; varying vec2 vUv, vL, vR, vT, vB;
    void main(){ float L = texture2D(uPressure, vL).x, R = texture2D(uPressure, vR).x, T = texture2D(uPressure, vT).x, B = texture2D(uPressure, vB).x;
      gl_FragColor = vec4((L + R + B + T - texture2D(uDivergence, vUv).x) * .25, 0., 0., 1.); }`,
    { uPressure: { value: null }, uDivergence: { value: null }, texelSize: { value: simTexel } }, NB_VS);
  const gradMat = sh(`
    uniform sampler2D uPressure, uVelocity; varying vec2 vUv, vL, vR, vT, vB;
    void main(){ float L = texture2D(uPressure, vL).x, R = texture2D(uPressure, vR).x, T = texture2D(uPressure, vT).x, B = texture2D(uPressure, vB).x;
      vec2 v = texture2D(uVelocity, vUv).xy - vec2(R - L, T - B); gl_FragColor = vec4(v, 0., 1.); }`,
    { uPressure: { value: null }, uVelocity: { value: null }, texelSize: { value: simTexel } }, NB_VS);
  const scaleMat = sh(`uniform sampler2D uTexture; uniform float value; varying vec2 vUv;
    void main(){ gl_FragColor = value * texture2D(uTexture, vUv); }`, { uTexture: { value: null }, value: { value: 0.8 } });
  const splatMat = sh(`
    uniform sampler2D uTarget; uniform float aspect, radius; uniform vec3 color; uniform vec2 point; varying vec2 vUv;
    void main(){ vec2 p = vUv - point; p.x *= aspect; float g = exp(-dot(p, p) / radius);
      gl_FragColor = vec4(texture2D(uTarget, vUv).xyz + g * color, 1.); }`,
    { uTarget: { value: null }, aspect: { value: 1 }, radius: { value: 0.001 }, color: { value: new THREE.Vector3() }, point: { value: new THREE.Vector2() } });
  
  function splatInto(target, x, y, c0, c1, radius, c2 = 0) {
    const u = splatMat.uniforms;
    u.aspect.value = W / H; u.point.value.set(x, y); u.radius.value = radius * (W > H ? W / H : 1);
    u.uTarget.value = target.read.texture; u.color.value.set(c0, c1, c2);
    pass(splatMat, target.write); target.swap();
  }
  let fluidAwake = 2.5, hoverAwake = 0, warpAmt = 1;
  const splat = (x, y, dx, dy, radius) => { fluidAwake = 2.5; splatInto(velocity, x, y, dx, dy, radius); };
  
  function stepFluid(dt) {
    curlMat.uniforms.uVelocity.value = velocity.read.texture; pass(curlMat, curlRT);
    vorticityMat.uniforms.uVelocity.value = velocity.read.texture; vorticityMat.uniforms.uCurl.value = curlRT.texture;
    vorticityMat.uniforms.dt.value = dt; pass(vorticityMat, velocity.write); velocity.swap();
    divergenceMat.uniforms.uVelocity.value = velocity.read.texture; pass(divergenceMat, divergenceRT);
    scaleMat.uniforms.uTexture.value = pressure.read.texture; scaleMat.uniforms.value.value = 0.8; pass(scaleMat, pressure.write); pressure.swap();
    pressureMat.uniforms.uDivergence.value = divergenceRT.texture;
    for (let i = 0; i < 12; i++) { pressureMat.uniforms.uPressure.value = pressure.read.texture; pass(pressureMat, pressure.write); pressure.swap(); }
    gradMat.uniforms.uPressure.value = pressure.read.texture; gradMat.uniforms.uVelocity.value = velocity.read.texture;
    pass(gradMat, velocity.write); velocity.swap();
    const a = advectMat.uniforms; a.dt.value = dt;
    a.uVelocity.value = velocity.read.texture; a.uSource.value = velocity.read.texture; a.dissipation.value = 0.9;
    pass(advectMat, velocity.write); velocity.swap();
  }
  
  /* hover trail: a soft field that builds where the cursor moves and slowly evaporates */
  const hover = dfbo(...res(220));
  
  /* ---------- 2. object: particles → density → short ink trail → blur. Full-screen, no frames ---------- */
  const half = () => [Math.round(W * PR / 2), Math.round(H * PR / 2)];
  const full = () => [Math.round(W * PR), Math.round(H * PR)];
  const rtDen = fbo(...half());          // the object is blurred anyway — half resolution is invisible and 4× cheaper
  const objInk = dfbo(...half());
  const geo = new THREE.BufferGeometry();
  const aFrom = new Float32Array(shapes[0]), aTo = new Float32Array(shapes[0]);
  const mFrom = new Float32Array(marks[0]), mTo = new Float32Array(marks[0]);
  const rnd = new Float32Array(N), size = new Float32Array(N), off = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    rnd[i] = R(); size[i] = 0.6 + R() * 0.9;
    const d = dir(), m = 0.35 + R() * 1.2;
    off[i * 3] = d[0] * m; off[i * 3 + 1] = d[1] * m; off[i * 3 + 2] = d[2] * m;
  }
  geo.setAttribute("position", new THREE.BufferAttribute(aFrom, 3));          // shape we come from
  geo.setAttribute("aTo", new THREE.BufferAttribute(aTo, 3));                  // shape we go to (uploaded only when it changes)
  geo.setAttribute("aOff", new THREE.BufferAttribute(off, 3));
  const tearAttr = new THREE.BufferAttribute(new Float32Array(N * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute("aTear", tearAttr);
  geo.setAttribute("aRand", new THREE.BufferAttribute(rnd, 1));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setAttribute("aMarkA", new THREE.BufferAttribute(mFrom, 1));
  geo.setAttribute("aMarkB", new THREE.BufferAttribute(mTo, 1));
  const denMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uPlastic: { value: 0.03 }, uScale: { value: 100 }, uSpread: { value: 0 }, uGain: { value: 1 }, uDK: { value: NK },
                uMT: { value: 0 }, uTime: { value: 0 }, uDrift: { value: 0 }, uDrum: { value: 0 } },
    vertexShader: `
      uniform float uPlastic, uScale, uSpread, uMT, uTime, uDrift, uDrum;
      attribute float aRand, aSize, aMarkA, aMarkB; attribute vec3 aTo, aOff, aTear; varying float vPl;
      void main() {
        vec3 p = mix(position, aTo, uMT) + aOff * uSpread;
        p.x += sin(uTime * .9 + aRand * 40.) * .01;
        p.y += cos(uTime * .7 + aRand * 30.) * .01;
        if (uDrift > 0. && aRand > .95) {                 // dust blowing off the head
          float ph = fract(uTime * .06 + aRand * 37.);
          p.x += ph * ph * 1.6 * uDrift; p.y += (ph * .6 + sin(ph * 6. + aRand * 90.) * .1) * uDrift;
        }
        if (uDrum > 0.) {                                 // spin-dry: swirl and fling outward
          float rl = length(p.xy), a2 = atan(p.y, p.x) + uDrum * (1.2 + rl * 2.4);
          p.xy = vec2(cos(a2), sin(a2)) * rl * (1. + uDrum * .7 * aRand * aRand);
        }
        p += aTear;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vPl = max(1.0 - step(uPlastic, aRand), step(.5, mix(aMarkA, aMarkB, uMT)));   // random specks, or the formation's own marks
        gl_PointSize = min(aSize * (vPl > .5 ? .38 : 1.) * (1. + uSpread * .8) * uScale / -mv.z, 128.);
      }`,
    fragmentShader: `
      uniform float uGain, uDK; varying float vPl;
      void main() { vec2 c = gl_PointCoord - .5; float g = exp(-dot(c, c) * 12.);
        gl_FragColor = vec4(g * .1 * uGain * (1. - vPl * .5), g * vPl * .9 * uDK, 0., 1.); }`,
  });
  const points = new THREE.Points(geo, denMat);
  points.frustumCulled = false;   // positions are computed on the GPU
  const objScene = new THREE.Scene(); objScene.add(points);
  const camera = new THREE.PerspectiveCamera(35, W / H, 0.05, 50);
  camera.position.set(0, 0, 4);
  const TAN = Math.tan(THREE.MathUtils.degToRad(17.5));
  const objInkMat = sh(`
    uniform sampler2D uPrev, uDen; uniform float uDecay; varying vec2 vUv;
    void main(){ gl_FragColor = max(texture2D(uPrev, vUv) * uDecay, vec4(texture2D(uDen, vUv).rg, 0., 1.)); }`,
    { uPrev: { value: null }, uDen: { value: rtDen.texture }, uDecay: { value: 0.8 } });
  
  const blurA = fbo(...half()), blurB = fbo(...half());
  const tbA = fbo(...half()), tbB = fbo(...half());   // big type
  const tsA = fbo(...full()), tsB = fbo(...full());   // small type keeps full resolution at rest…
  const tsHA = fbo(...half()), tsHB = fbo(...half());  // …and drops to half while it melts (the blur is wide then anyway)
  const blurMat = sh(`
    uniform sampler2D uTexture; uniform vec2 uStep; uniform float uFlip; varying vec2 vUv;
    void main(){
      vec2 uv = uFlip > .5 ? vec2(vUv.x, 1. - vUv.y) : vUv;             // a raw canvas source is stored upside down
      vec4 s = vec4(0.); float wsum = 0.;
      for (int i = -8; i <= 8; i++) { float w = exp(-float(i * i) / 24.); s += texture2D(uTexture, uv + uStep * float(i)) * w; wsum += w; }
      gl_FragColor = s / wsum; }`, { uTexture: { value: null }, uStep: { value: new THREE.Vector2() }, uFlip: { value: 0 } });
  function blur2(src, a, b, rx, ry) {
    const u = blurMat.uniforms;
    u.uFlip.value = src.isCanvasTexture ? 1 : 0; u.uTexture.value = src; u.uStep.value.set(rx / 8 / W, 0); pass(blurMat, a);
    u.uFlip.value = 0; u.uTexture.value = a.texture; u.uStep.value.set(0, ry / 8 / H); pass(blurMat, b);
  }
  
  /* ---------- 3. typography: big figures and small copy on separate masks so each gets its own ink bleed ---------- */
  const mkCanvas = (k = 1) => { const c = document.createElement("canvas"); c.width = Math.round(W * PR * k); c.height = Math.round(H * PR * k); return c; };
  // the big type is blurred and thresholded into ink, so half resolution looks the same — and is ¼ of the pixels to upload,
  // which is what Safari pays most for (it copies canvases to WebGL far more slowly than Chrome)
  const BIG_S = 0.5, cpr = (ctx) => (ctx === bigCtx ? PR * BIG_S : PR);
  const bigCan = mkCanvas(BIG_S), smallCan = mkCanvas();
  const bigCtx = bigCan.getContext("2d"), smallCtx = smallCan.getContext("2d");
  bigCan.__n = "big"; smallCan.__n = "small";
  // canvases go to the GPU exactly as they are (no Y flip, no un-premultiply): Safari otherwise converts every pixel on the
  // CPU on each upload. Shaders read them with a flipped v instead.
  const canvasTex = (c) => { const t = new THREE.CanvasTexture(c); t.flipY = false; t.premultiplyAlpha = true; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; };
  // [perf] each type layer has two GPU textures and uploads into the one the last frame did NOT draw with: re-filling a
  // texture that in-flight GPU work still reads forces the driver to wait (or copy) — the finale's per-frame word motion
  // used to stall 15–40 ms on exactly that
  const texPair = (c) => { const p = [canvasTex(c), canvasTex(c)]; let i = 0;
    return { get tex() { return p[i]; }, flip() { i ^= 1; p[i].needsUpdate = true; return p[i]; }, dispose() { p[0].dispose(); p[1].dispose(); } }; };
  let bigPair = texPair(bigCan), smallPair = texPair(smallCan);
  let bigTex = bigPair.tex, smallTex = smallPair.tex;
  const fmt = (v, dec) => v.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
  // short lines (≤ 6 words) and no little words left hanging at a line end
  const HANG = new Set(["a", "an", "the", "of", "to", "in", "on", "at", "by", "for", "and", "or", "but", "as", "is", "it", "we", "our", "from", "with", "into", "than", "that", "per", "up", "so", "no", "not", "be", "can", "one", "its", "—", "–"]);
  function wrap(ctx, text, maxW, maxWords = 6) {
    const lines = [[]];
    for (const w of text.split(" ")) {
      const cur = lines[lines.length - 1];
      const t = [...cur, w].join(" ");
      if (cur.length && (cur.length >= maxWords || ctx.measureText(t).width > maxW)) lines.push([w]); else cur.push(w);
    }
    for (let i = 0; i < lines.length - 1; i++) {
      while (lines[i].length > 1 && HANG.has(lines[i][lines[i].length - 1].toLowerCase().replace(/[^a-z—–]/g, ""))) lines[i + 1].unshift(lines[i].pop());
    }
    return lines.map((l) => l.join(" "));
  }
  const zoneCache = [], HEAD_MW = 0.8, HEAD_OX = 0.084;   // phones/tablets: the head's box at most 80% of the width, nudged back to centre (measured)
  function zones(i) {
    return zoneCache[i] ||= SCENES[i].zones.map((r, k) => {
      if (COMPACT) r = SCENES[i].mz && SCENES[i].mz[k] !== undefined ? SCENES[i].mz[k] : r && (TABLET ? TABLET_ZONES : MOBILE_ZONES)[k];
      if (!r) return null;
      if (COMPACT && k > 0) return { x: GUT, y: r[1] * H, w: W - GUT * 2, h: r[3] * H };
  
      return { x: FX + r[0] * FW, y: r[1] * H, w: r[2] * FW, h: r[3] * H };
    });
  }
  let listStep = 0, listSlide = 0, fontsVer = 0;                                       // Found in: which quarter-row is drawn, and how far to slide it
  let typeKey = "", typeKeyS = "", lastBlurKey = "", lastBlurKeyS = "";
  const lineVel = new Float32Array(32);
  const tv = new Float32Array(N * 3);
  let curFrom = 0, curTo = 0, tearAlive = false;
  let lastSk = 1, listHold = 0;
  const ROWS = 96, rowMin = new Float32Array(ROWS), rowMax = new Float32Array(ROWS), sHalf = new Float32Array(ROWS), gapL = new Float32Array(32), gapR = new Float32Array(32);
  function drawFigure(sc, c, numVal) {
    const ctx = bigCtx;
    const lines = sc.title || [(sc.num.pre || "") + fmt(numVal, sc.num.dec || 0) + (sc.num.suf || "")];
    const ref = sc.title || [sc.num.ref || (sc.num.pre || "") + fmt(sc.num.to, sc.num.dec || 0) + (sc.num.suf || "")];
    ctx.font = `500 100px "Inter Tight"`; ctx.letterSpacing = "-6px";
    const w100 = Math.max(...ref.map((l) => ctx.measureText(l).width));
    const sz = Math.min(c.w * 0.96 / (w100 / 100), c.h / (lines.length * 0.82));
    ctx.font = `500 ${sz}px "Inter Tight"`; ctx.letterSpacing = `${-0.06 * sz}px`;
    // flush (the first screen): the last line's ink sits as far from the bottom edge as the title is from the left
    const base = sc.flush && !COMPACT ? H - (FX + GUT) - ctx.measureText(lines[lines.length - 1]).actualBoundingBoxDescent : c.y + c.h - sz * 0.06;
    lines.forEach((l, k) => {
      const lw = ctx.measureText(ref[k] || l).width;
      // centred by the ink itself on phones/tablets (the advance width leans left with this tight spacing and a "1"'s bearing)
      const mt = COMPACT ? ctx.measureText(l) : null;
      const x = COMPACT ? c.x + c.w / 2 - (mt.actualBoundingBoxRight - mt.actualBoundingBoxLeft) / 2 : sc.align === "center" ? c.x + (c.w - lw) / 2
        : sc.flush || sc.inkEdge ? FX + GUT + ctx.measureText(l).actualBoundingBoxLeft : c.x + IN;   // flush / inkEdge: each line's ink on the header's edge
      const by = base - (lines.length - 1 - k) * sz * 0.82, m = ctx.measureText(l);
      ctx.fillText(l, x, by);
      occ.push({ x: x - m.actualBoundingBoxLeft, y: by - m.actualBoundingBoxAscent, w: m.actualBoundingBoxLeft + m.actualBoundingBoxRight, h: m.actualBoundingBoxAscent + m.actualBoundingBoxDescent });
    });
  }
  const kickerText = (sc) => (sc.minute ? sc.minute + "  " : "") + sc.kicker.toUpperCase();   // scene markers set like match minutes
  // text set on a circle, letter by letter, starting at angle a0 (clockwise)
  function arcText(ctx, text, cx, cy, r, a0) {
    let a = a0;
    for (const ch of text) {
      const w = ctx.measureText(ch).width, da = w / r;
      ctx.save(); ctx.translate(cx + Math.cos(a + da / 2) * r, cy + Math.sin(a + da / 2) * r); ctx.rotate(a + da / 2 + Math.PI / 2);
      ctx.fillText(ch, -w / 2, 0); ctx.restore();
      a += da;
    }
    return a;
  }
  // slide 4 (alt 2): a washing-machine drum — rings of type turn with the scroll while fibres fling outward
  // the drum's dial + turning sentence: drawn once into its own small canvas, then turned (and grown, diving in) by the
  // composite shader — redrawing and re-uploading the full copy layer every frame was what made this scene slow in Safari
  const RING_ROT0 = -Math.PI * 0.95;
  const ringCan = document.createElement("canvas"), ringCtx = ringCan.getContext("2d");
  let ringTex = null, ringKey = "";
  function drumRing(sc) {
    const o = zones(SCENES.indexOf(sc))[0];
    return { cx: o.x + o.w / 2, cy: o.y + o.h / 2, R: Math.min(o.w, o.h) * 0.5 };
  }
  function drawDrum(sc) {
    const { R } = drumRing(sc), half = R * 1.1 + 14, key = W + "x" + H + "|" + PR;
    if (key === ringKey) return;
    ringKey = key;
    ringCan.width = ringCan.height = Math.ceil(half * 2 * PR);
    const ctx = ringCtx, c = half;
    ctx.setTransform(PR, 0, 0, PR, 0, 0); ctx.clearRect(0, 0, half * 2, half * 2); ctx.fillStyle = ctx.strokeStyle = "#fff"; ctx.lineWidth = 1;
    for (const k of [1.0, 1.06]) { ctx.beginPath(); ctx.arc(c, c, R * k, 0, TAU); ctx.stroke(); }
    for (let t = 0; t < 72; t++) {                                  // dial ticks
      const a = t / 72 * TAU, l = t % 6 ? 4 : 9;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * R * 1.09, c + Math.sin(a) * R * 1.09); ctx.lineTo(c + Math.cos(a) * (R * 1.09 + l), c + Math.sin(a) * (R * 1.09 + l)); ctx.stroke();
    }
    // only the sentence turns, on a ring inside the drum
    ctx.font = `500 ${(COMPACT ? 13 : 15) * U}px "Inter Tight"`; ctx.letterSpacing = "0px"; ctx.textBaseline = "alphabetic";
    arcText(ctx, sc.ringText, c, c, R * 0.86, RING_ROT0);
    if (ringTex) ringTex.dispose();
    ringTex = canvasTex(ringCan); compMat.uniforms.uRingTex.value = ringTex;
    compMat.uniforms.uRingHalf.value = half * PR;
  }
  // slide 6 (alt 2): one brain, a divider — left of it is 2016, right of it is 2024
  let compareX = 0;
  function drawCompare(sc) {
    const o = zones(SCENES.indexOf(sc))[0], ctx = smallCtx, x = compareX;
    ctx.fillRect(x, o.y - 10, 1, o.h + 20);
    ctx.beginPath(); ctx.arc(x, o.y + o.h / 2, 7, 0, TAU); ctx.fill();
    ctx.font = `400 ${11 * U}px "JetBrains Mono"`; ctx.letterSpacing = "0.5px";
    ctx.textAlign = "right"; ctx.fillText("← RAW FOOTAGE", x - 14, o.y + 4);
    ctx.textAlign = "left"; ctx.fillText("TRACKED →", x + 14, o.y + 4);
    // with a mouse the divider simply follows the cursor ("move"); on touch screens you hold and drag it
    { // the word sits on a little capsule (like the sound tip) with the letters cut out, so it holds up over the busy brain
      const w = matchMedia("(hover: none)").matches ? "DRAG" : "MOVE", ph = 20 * U, pw = ctx.measureText(w).width + 18 * U, cy = o.y + o.h / 2 + 22 + ph / 2;
      ctx.beginPath(); ctx.roundRect(x - pw / 2, cy - ph / 2, pw, ph, ph / 2); ctx.fill();
      const bl = ctx.textBaseline; ctx.textBaseline = "middle"; ctx.globalCompositeOperation = "destination-out";
      ctx.textAlign = "center"; ctx.fillText(w, x + 0.25 * U, cy + 0.5 * U); ctx.textAlign = "left";
      ctx.globalCompositeOperation = "source-over"; ctx.textBaseline = bl;
    }
    occ.push({ x: o.x, y: o.y - 12, w: o.w, h: 20 });                  // the year labels travel along the top: keep that strip free
  }
  function drawCopy(sc, c) {
    const ctx = smallCtx;
    let y = c.y + 11;
    const cx = COMPACT ? c.x + c.w / 2 : sc.flush ? FX + GUT : c.x + IN;   // phones and tablets: centred copy
    ctx.letterSpacing = "0px"; ctx.textAlign = COMPACT ? "center" : "left";
    const fs = (COMPACT ? 15 : 17.5) * U;
    ctx.font = `400 ${11 * U}px "JetBrains Mono"`; ctx.fillText(kickerText(sc), cx, y); y += 20 * U + fs * 0.78;
    ctx.font = `500 ${fs}px "Inter Tight"`; ctx.letterSpacing = "-0.2px";
    let tw = 0;
    for (const l of wrap(ctx, sc.text, COMPACT ? Math.min(c.w, 34 * fs) : c.w - IN)) { ctx.fillText(l, cx, y); tw = Math.max(tw, ctx.measureText(l).width); y += fs * 1.2; }
    occ.push({ x: COMPACT ? cx - tw / 2 : cx, y: c.y - 4, w: tw, h: y - fs * 0.9 - c.y });
    ctx.textAlign = "left";
    if (sc.list) {
      y += 18 * U;
      sc.list.forEach((l, k) => {
        ctx.fillRect(c.x + IN, y, c.w - IN, 1);
        ctx.font = `400 ${10 * U}px "JetBrains Mono"`; ctx.fillText(`0${k + 1}`, c.x + IN, y + 23 * U);
        ctx.font = `500 ${15 * U}px "Inter Tight"`; ctx.fillText(l, c.x + IN + 32 * U, y + 23 * U); y += (COMPACT ? 32 : 37) * U;
      });
      ctx.fillRect(c.x + IN, y, c.w - IN, 1);
    }
  }
  function drawUnit(sc, c) {
    const ctx = smallCtx;
    ctx.font = `500 ${(COMPACT ? 22 : 30) * U}px "Inter Tight"`; ctx.letterSpacing = `${-0.03 * (COMPACT ? 22 : 30) * U}px`;
    const ux = COMPACT ? c.x + c.w / 2 : c.x + IN; ctx.textAlign = COMPACT ? "center" : "left";
    ctx.fillText(sc.unit, ux, c.y + 28 * U);
    occ.push({ x: COMPACT ? ux - c.w / 2 : ux, y: c.y, w: COMPACT ? c.w : ctx.measureText(sc.unit).width, h: 52 * U });
    ctx.font = `400 ${10 * U}px "JetBrains Mono"`; ctx.fillText(sc.src.toUpperCase(), ux, c.y + 48 * U);
    if (sc.note) {                                                     // the qualifier stays right under the claim
      ctx.font = `500 ${13 * U}px "Inter Tight"`; ctx.letterSpacing = "-0.1px";
      let y = c.y + 70 * U;
      for (const l of wrap(ctx, sc.note, COMPACT ? c.w : c.w - IN, 99)) { ctx.fillText(l, ux, y); y += 16 * U; }
    }
    ctx.textAlign = "left";
  }
  // "Found in": the list drifts past a plastic shard with the scroll; every line parts around the shard's silhouette
  // Found in: rows start just under the shard and end once the last has passed it. They are drawn at a position snapped to
  // a quarter row; the shader slides the canvas the rest of the way (listSlide) — so the canvas is redrawn a few dozen times
  // over the whole list instead of on every frame
  function listGeom(sc) {
    const n = sc.inside.length;
    let lh = COMPACT ? H * 0.06 : Math.min(H * 0.1, FW * 0.06), fs = lh * 0.86;
    if (COMPACT) {
      bigCtx.font = `500 100px "Inter Tight"`; bigCtx.letterSpacing = "-4.5px";
      const wMax = Math.max(...sc.inside.concat(sc.around).map((t) => bigCtx.measureText(t).width)) / 100;
      fs = Math.min(fs, (W * 0.41 - 30) / wMax); lh = fs / 0.86;
    }
    const top = lerp(H * 0.82, H * 0.3 - (n - 1) * lh, listHold), step = lh / 6, topQ = Math.ceil(top / step) * step;
    return { n, lh, fs, top, topQ };
  }
  function drawList(sc, v) {
    const big = bigCtx, small = smallCtx, { n, lh, fs, topQ } = listGeom(sc);
    small.font = `400 ${10 * U}px "JetBrains Mono"`; small.letterSpacing = "0.5px";
    small.textAlign = "right"; small.fillText("INSIDE US ←", W / 2 - 18, H * 0.13);
    small.textAlign = "left"; small.fillText("→ AROUND US", W / 2 + 18, H * 0.13);
    big.font = `500 ${fs}px "Inter Tight"`; big.letterSpacing = `${-0.045 * fs}px`;
    for (let i = 0; i < n; i++) {
      const o = 0;
      const y = topQ + i * lh;
      // every row parts around the shard's silhouette at its height. The silhouette is eased over time (sHalf), and its
      // width taken with a soft falloff over ±1.5 rows, so the gap swells and closes gradually as a row passes the shard
      const yc = y - fs * 0.35, win = lh * 1.5, cx = W / 2;
      let half = 0;
      for (let b = Math.max(0, Math.floor((yc - win) / H * ROWS)); b <= Math.min(ROWS - 1, Math.floor((yc + win) / H * ROWS)); b++) {
        const wgt = 1 - Math.abs((b + 0.5) / ROWS * H - yc) / win;
        if (wgt > 0) half = Math.max(half, sHalf[b] * (wgt * wgt * (3 - 2 * wgt)));
      }
      const tl = cx - Math.max(18, half + 26), tr = cx + Math.max(18, half + 26);
      gapL[i] = tl; gapR[i] = tr;
      const xs = (i % 2 ? 1 : -1) * Math.abs(o) * 28;
      big.textAlign = "right"; big.fillText(sc.inside[i], gapL[i] + xs, y);
      big.textAlign = "left"; big.fillText(sc.around[i], gapR[i] + xs, y);
    }
    big.textAlign = "left"; small.textAlign = "left";
    small.font = `400 ${11 * U}px "JetBrains Mono"`; small.fillText(kickerText(sc), FX + GUT, COMPACT ? H * 0.09 : H * 0.13);
  }
  // "Open questions": big dot-matrix lines drifting apart, a mirrored echo, dense mono columns
  // the size of the "What we don't know yet" title; the timeline's places grow to most of it once it takes the screen
  const unkSz = () => TABLET ? Math.min(W * 0.15, H * 0.1) : COMPACT ? Math.min(W * 0.14, H * 0.08) : Math.min(H * 0.15, FW * 0.1);
  const tlLabelPx = (u, foc) => lerp(13 * u, unkSz() * (COMPACT ? 0.62 : 0.58), foc);
  function drawUnknowns(sc, time, v) {
    const big = bigCtx, small = smallCtx;
    // scrolling on: the title and the questions dissolve, the timeline grows into the centre and is drawn on by the scroll
    const focus = ss(0.08, 0.38, listHold), gone = ss(0.03, 0.3, listHold);
    const sz = unkSz();
    big.font = `500 ${sz}px "Inter Tight"`; big.letterSpacing = `${-0.055 * sz}px`;
    ["What we", "don't know", "yet  ("].forEach((l, i) => {
      // drift only to the right of the page margin, never past the left edge
      const dx = (Math.sin(time * 0.22 + i * 1.7) * 0.5 + 0.5) * FW * 0.012 + Math.max(0, v * 30 * (i % 2 ? 1 : -1));
      if (COMPACT) {                                                    // phones and tablets: centred by the ink, drifting either way
        big.textAlign = "center"; const m = big.measureText(l);
        big.fillText(l, W / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2 + (dx - FW * 0.006) * 0.6, H * 0.11 + sz + i * sz * 0.82);
        big.textAlign = "left";
      } else big.fillText(l, FX + GUT + dx, H * 0.27 + i * sz * 0.82);   // same 82% leading as the other big titles
    });
    if (!COMPACT) {                                                     // (the mirrored echo is decorative: no room for it on a phone)
    big.save(); big.translate(0, H * 0.83); big.scale(1, -1);
    big.font = `500 ${sz * 0.7}px "Inter Tight"`; big.letterSpacing = `${-0.055 * sz * 0.7}px`;
    // the echo is a reflection in water: drawn as a blur (its shadow) so the ink threshold softens and thins it
    const ex = FX + 28 * U + FW * 0.02 + (Math.sin(time * 0.18) * 0.5 + 0.5) * 20 + Math.max(0, -v * 30), OFF = 1e4;
    big.shadowColor = "#fff"; big.shadowBlur = sz * 0.03 * cpr(big); big.shadowOffsetX = OFF * cpr(big);
    big.fillText(")   yet know", ex - OFF, 0);
    big.restore();
    }
  
    small.font = `400 ${10 * U}px "JetBrains Mono"`; small.letterSpacing = "0.4px"; small.textAlign = "left";
    // tablets: the questions in two columns with their answers under the title; phones: one column, questions only
    const gap = TABLET ? 28 * U : FW * 0.025, x0 = COMPACT ? GUT : FX + FW / 2 + 18 * U, colW = TABLET ? (W - GUT * 2 - gap) / 2 : COMPACT ? W - GUT * 2 : FW * 0.2;
    if (!COMPACT) { small.textAlign = "right"; small.fillText("FIG 008", FX + FW / 2 - 18 * U, H * 0.13); small.textAlign = "left"; small.fillText("( " + kickerText(sc) + " )", x0, H * 0.13); }   // one line, split evenly around the page centre: the figure number left of it, the label and the questions right
    const qTop = COMPACT ? H * 0.11 + sz * 2.64 + 28 * U : H * 0.2, cols = [qTop, qTop];
    const PHONE_C = COMPACT && !TABLET;                                 // phones: the questions centred under the title
    small.textAlign = PHONE_C ? "center" : "left";
    sc.questions.forEach(([q, a], i) => {
      const col = PHONE_C ? 0 : i % 2, x = PHONE_C ? W / 2 : x0 + col * (colW + gap);
      let y = cols[col];
      small.font = `400 ${10 * U}px "JetBrains Mono"`; small.letterSpacing = "0.4px";
      small.fillText(`0${i + 1}`, x, y); y += (COMPACT && !TABLET ? 20 : 27) * U;                   // sentence case, same type as the rest of the site
      small.font = `500 ${15 * U}px "Inter Tight"`; small.letterSpacing = "-0.2px";
      small.fillText(q, x, y); y += 19 * U;
      small.font = `400 ${13 * U}px "Inter Tight"`;
      if (!COMPACT || TABLET) for (const l of wrap(small, a, colW)) { small.fillText(l, x, y); y += 16.5 * U; }   // on a phone: the questions alone
      cols[col] = y + (COMPACT && !TABLET ? 12 : 26) * U;
    });
    small.textAlign = "left";
    if (gone > 0) { bleedOut(big, gone, sz * 0.3); bleedOut(small, gone, 16 * U); }   // dissolves like ink in water, same as "Plastic" in the finale
    tlBase = { a0: x0, ay: Math.max(COMPACT ? H * 0.7 : H * 0.76, Math.max(...cols) + 40 * U) };   // the timeline itself lives on its own layer
  }
  // the timeline: redrawn as you scroll, so it has its own canvas — a band around the line at ¾ resolution, a fraction of a
  // full-screen upload (re-sending the whole copy layer every frame is what made this scene stutter in Safari)
  // how long the focused line must be so that every place fits before the next year's mark (all on one line)
  const tlFrac = (yr) => (yr < 2020 ? (yr - 2003) / 17 * 0.3 : 0.3 + (yr - 2020) / 8 * 0.7);
  function tlFocusLen(span) {
    const k = COMPACT ? 1.25 : 1.75, u = U * k, foc = 1, tL = tlLabelPx(u, foc) / 13;
    tlCtx.font = `500 ${13 * tL}px "Inter Tight"`; tlCtx.letterSpacing = `${-0.05 * 13 * tL}px`;
    const ev = TIMELINE.concat([[2028, "next: ?"]]);
    let need = span * (COMPACT ? 2.6 : 1.9);
    for (let i = 0; i < ev.length - 1; i++) {
      const w = tlCtx.measureText(ev[i][1]).width + 36 * U + (i === ev.length - 2 ? tlCtx.measureText("next: ?").width : 0);   // "next: ?" hangs left of the end
      need = Math.max(need, w / (tlFrac(ev[i + 1][0]) - tlFrac(ev[i][0])));
    }
    return need;
  }
  let tlBase = null, tlKey = "", tlTex = null, tlBand = { top: 0, h: 1 };
  const TL_K0 = COMPACT ? 1 : 1.3, TL_K1 = COMPACT ? 1.25 : 1.75;   // the timeline's scale at rest (under the questions) and focused
  const TL_S = 0.75, tlCan = document.createElement("canvas"), tlCtx = tlCan.getContext("2d");
  function updateTimeline(sc, on) {
    const cu = compMat.uniforms;
    if (!on || !tlBase) { cu.uTlBand.value.w = 0; return; }
    const focus = ss(0.08, 0.38, listHold), e = focus * focus * (3 - 2 * focus);
    const a0 = tlBase.a0, a1 = COMPACT ? W - GUT : FX + FW * 0.93, ay = tlBase.ay;
    const b0 = COMPACT ? GUT : FX + FW * 0.09, b1 = COMPACT ? W - GUT : FX + FW * 0.91;
    // focused, the timeline is wider than the screen and the page pans with the drawing head — a horizontal scroll,
    // fully drawn a little before the hold ends so "next: ?" gets a moment, the open end finishing centred
    const rev = 0.17 + 0.83 * ss(0.1, 0.82, listHold), len = lerp(a1 - a0, tlFocusLen(b1 - b0), e);
    const pan = Math.max(len * rev - (FX + FW / 2 - b0), 0) * e;
    // phones and tablets: at rest the first year (2004) sits centred like the rest of the section, then eases into the pan
    const t0 = (COMPACT ? lerp(W / 2 - len * tlFrac(TIMELINE[0][0]), b0 - pan, e) : lerp(a0, b0, e) - pan), y = lerp(ay, H * 0.5, e), k = lerp(TL_K0, TL_K1, e);
    const bh = Math.round(H * 0.5), top = Math.round(Math.min(Math.max(y - H * 0.24, 0), H - bh));
    const key = [W, H, PR, Math.round(t0), Math.round(y), k.toFixed(3), rev.toFixed(4), tlEnd.on.toFixed(2)].join("|");
    if (key !== tlKey) {
      tlKey = key;
      const cw = Math.round(W * PR * TL_S), ch = Math.round(bh * PR * TL_S);
      if (tlCan.width !== cw || tlCan.height !== ch) { tlCan.width = cw; tlCan.height = ch; if (tlTex) { tlTex.dispose(); tlTex = null; } }
      tlBand = { top, h: bh };
      tlCtx.setTransform(PR * TL_S, 0, 0, PR * TL_S, 0, -top * PR * TL_S); tlCtx.clearRect(0, top, W, bh);
      tlCtx.fillStyle = "#fff"; tlCtx.textBaseline = "alphabetic";
      drawTimeline(t0, t0 + len, y, k, rev);
      if (!tlTex) { tlTex = canvasTex(tlCan); cu.uTlTex.value = tlTex; } else tlTex.needsUpdate = true;
    }
    cu.uTlBand.value.set(tlBand.top / H, tlBand.h / H, 0, 1);
  }
  // dissolve what is on a layer so far like ink in water: it bleeds (blur) and thins (less ink) until the threshold lets go of it
  let bleedCan = null;
  function bleedOut(ctx, amt, radius) {
    if (amt >= 1) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.restore(); return; }
    const cv = ctx.canvas;
    if (!bleedCan || bleedCan.width !== cv.width || bleedCan.height !== cv.height) { bleedCan = document.createElement("canvas"); bleedCan.width = cv.width; bleedCan.height = cv.height; }
    const b = bleedCan.getContext("2d");
    b.clearRect(0, 0, cv.width, cv.height); b.drawImage(cv, 0, 0);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.globalAlpha = 1 - amt * 0.72; ctx.shadowColor = "#fff"; ctx.shadowBlur = amt * radius * cpr(ctx); ctx.shadowOffsetX = cv.width;
    ctx.drawImage(bleedCan, -cv.width, -amt * radius * 0.3 * cpr(ctx));       // only the (blurred) shadow lands on the canvas
    ctx.restore();
  }
  // where plastic has been found, year by year — drawn out with the scroll, ending in an open question
  const TIMELINE = [[2004, "“microplastics” named"], [2021, "placenta"], [2022, "blood"], [2024, "arteries"], [2025, "brain"]];
  const tlEnd = { x: 0, y: 0, on: 0, k: 1 };
  function drawTimeline(x0, x1, y, k, rev) {
    const u = U * k;                                                    // the whole graphic scales up as it takes the centre
    // …and once it is the whole scene its words become headlines: years and places grow well past the line's own scale
    const foc = Math.min(Math.max((k - TL_K0) / (TL_K1 - TL_K0), 0), 1), tY = u * (1 + 1.1 * foc), tL = tlLabelPx(u, foc) / 13;
    const L1 = y + 14 * u + 13 * tL * 0.8, L2 = L1 + 13 * tL * 1.08;     // label baselines, two rows
    // the quiet years 2003–2020 take a third of the line, the busy 2020s the rest
    const c = tlCtx, Y0 = 2003, Y1 = 2028, YM = 2020, X = (yr) => x0 + (x1 - x0) * (yr < YM ? (yr - Y0) / (YM - Y0) * 0.3 : 0.3 + (yr - YM) / (Y1 - YM) * 0.7);
    const xr = x0 + (x1 - x0) * rev;
    // ink: every mark condenses out of a soft blot as the drawing head reaches it (blurred ink → crisp after the threshold)
    const ink = (x, draw) => inkA(Math.min(Math.max((xr - x) / (55 * u), 0), 1), draw);
    const inkA = (a, draw) => {
      if (a <= 0) return;
      if (a >= 1) { draw(0); return; }
      c.save(); c.shadowColor = "#fff"; c.shadowBlur = (1 - a) * 14 * u * PR * TL_S; c.shadowOffsetX = 1e4 * PR * TL_S;
      draw(-1e4, (1 - a) * 8 * u); draw(-1e4, (1 - a) * 8 * u); c.restore();          // twice: a blot dense enough to cross the threshold
    };
    c.font = `400 ${10 * u}px "JetBrains Mono"`; c.letterSpacing = "0.4px"; c.textAlign = "left";
    const tx = Math.max(x0, FX + 28 * U);                                // the heading stays on screen while the line runs past
    if (COMPACT) c.textAlign = "center";                                // phones and tablets: centred over the screen
    c.fillText("TIMELINE · WHERE IT HAS BEEN FOUND", COMPACT ? W / 2 : tx, y - 10 * u - 10 * tY - 26 * u);   // above the years
    c.textAlign = "left";
    // the line: crisp behind, a swelling wet tip at the head
    const lw = Math.max(1, Math.round(2 * foc * U)), endOn = ss(0.975, 1, rev);
    // once the head arrives, the end drop (UI layer) takes over from the tip: the line stops short of it and the tip's own
    // dot goes, or the two would cut each other (XOR) into a ring with a dot inside
    const xe = xr - endOn * 4 * u;
    c.fillRect(x0, y - lw / 2 + 0.5, xe - x0, lw);
    c.save(); c.shadowColor = "#fff"; c.shadowBlur = 3 * u * PR * TL_S; c.shadowOffsetX = 1e4 * PR * TL_S;            // a wet, slightly swollen tip
    if (endOn < 1) for (let i = 0; i < 2; i++) { c.fillRect(xe - 40 * u - 1e4, y - 0.5, 40 * u, 2); c.beginPath(); c.arc(xr - 1e4, y + 0.5, 2.2 * u * (1 - endOn), 0, TAU); c.fill(); }
    c.restore();
    for (let yr = Y0 + 1; yr < Y1; yr++) { const x = X(yr); if (x < W + 50 && x > -50) ink(x, (o, d = 0) => c.fillRect(x + o, y - 2 * u + d * 0.3, 1, 4 * u)); }   // a tick per year
    TIMELINE.forEach(([yr, label], i) => {
      const x = X(yr), row = i % 2;                        // alternate rows so neighbouring years don't collide
      c.font = `500 ${13 * tL}px "Inter Tight"`; c.letterSpacing = `${-0.05 * 13 * tL}px`;
      if (x + c.measureText(label).width < -50 || x > W + 50) return;   // gone only once the whole (headline-sized) label has left
      ink(x, (o, d = 0) => {
        const base = L1;                                                 // all places on one line
        c.beginPath(); c.arc(x + o, y, 3 * u * (1 + 0.4 * foc), 0, TAU); c.fill();
        c.fillRect(x + o, y + 4 * u, lw, base - 13 * tL * 0.78 - y - 4 * u - 6 * u);
        c.font = `400 ${10 * tY}px "JetBrains Mono"`; c.letterSpacing = "0.4px"; c.fillText(String(yr), x + o - 2 * u, y - 10 * u + d);   // all years on one line
        c.font = `500 ${13 * tL}px "Inter Tight"`; c.letterSpacing = `${-0.05 * 13 * tL}px`; c.fillText(label, x + o - 2 * u, base + d);
      });
      c.letterSpacing = "0.4px";
    });
    // the open end: a liquid drop (drawn in the UI layer) and its label
    // the end drop is the line's own head: it rides on the tip and only swells once the head has arrived (no lone dot ahead of it)
    tlEnd.x = xr; tlEnd.y = y; tlEnd.on = endOn; tlEnd.k = k;
    if (tlEnd.on > 0) inkA(tlEnd.on, (o, d = 0) => {
      c.fillRect(x1 + o, y + 7 * u, lw, L1 - 13 * tL * 0.78 - y - 13 * u);
      c.font = `400 ${10 * tY}px "JetBrains Mono"`; c.textAlign = "right"; c.fillText("20??", x1 + o + 4 * u, y - 10 * u + d);
      c.font = `500 ${13 * tL}px "Inter Tight"`; c.letterSpacing = `${-0.05 * 13 * tL}px`; c.fillText("next: ?", x1 + o + 4 * u, L1 + d); c.textAlign = "left"; c.letterSpacing = "0.4px";
    });
  }
  // micro-graphics: index squares, registration marks, figure label, callouts, scale bar, footnote
  let navPos = 0, drumExit = 0;
  // what the type of this scene covers (big figure, copy, unit), so the small labels can step out of its way
  const occ = [], PADO = 10;
  const hits = (x, y, w, h) => occ.some((r) => x < r.x + r.w + PADO && x + w > r.x - PADO && y < r.y + r.h + PADO && y + h > r.y - PADO);
  function drawMicro(sc, si, z) {
    const ctx = smallCtx;
    ctx.font = `400 ${10 * U}px "JetBrains Mono"`; ctx.letterSpacing = "0.4px"; ctx.textAlign = "left";
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1;
    const RX = FX + FW;   // right edge of the safe frame
  
    if (sc.foot && !COMPACT) { ctx.textAlign = "right"; ctx.fillText(sc.foot.toUpperCase(), RX - 40, H - 24 * U); ctx.textAlign = "left"; }
    else if (sc.foot) {
      ctx.font = `400 ${9 * U}px "JetBrains Mono"`;
      // balanced: the narrowest width that keeps the same number of lines, so the last line never holds a lone word
      const fw0 = W - GUT * 2 - 24 * U, n0 = wrap(ctx, sc.foot.toUpperCase(), fw0, 99).length;
      let lo = fw0 * 0.4, hi = fw0;
      if (n0 > 1) for (let it = 0; it < 12; it++) { const m = (lo + hi) / 2; if (wrap(ctx, sc.foot.toUpperCase(), m, 99).length > n0) lo = m; else hi = m; }
      const ls = wrap(ctx, sc.foot.toUpperCase(), hi, 99);
      ctx.textAlign = "center";
      ls.forEach((l, k) => ctx.fillText(l, W / 2, H - 18 * U - (ls.length - 1 - k) * 12 * U));
      ctx.font = `400 ${10 * U}px "JetBrains Mono"`; ctx.textAlign = "left";
    }
    // scale bar
    if (!COMPACT) {
      const sx = RX - 40, sy = H - 46 * U;
      ctx.fillRect(sx - 60, sy, 60, 1); for (const t of [0, 30, 60]) ctx.fillRect(sx - 60 + t, sy - 4, 1, 5);
      ctx.textAlign = "right"; ctx.fillText("10 M", sx, sy - 8); ctx.textAlign = "left";
    }
    if (sc.shape == null || !z[0] || sc.kind === "list" || sc.kind === "unknowns") return;
    if (COMPACT && sc.shape === 0) return;                             // the cropped head needs no figure frame on a phone
    const o = z[0], X0 = Math.max(o.x, FX + 30), Y0 = Math.max(o.y, 60 * U), X1 = Math.min(o.x + o.w, RX - 50), Y1 = Math.min(o.y + o.h, H - 70 * U);
    if (sc.anchors) drawAnchors(sc, si);                                // first: its labels claim their space; crop marks and the figure label then avoid them
    for (const [px, py] of [[X0, Y0], [X1, Y0], [X0, Y1], [X1, Y1]]) { if (!hits(px - 6, py - 6, 12, 12)) { ctx.fillRect(px - 5, py, 11, 1); ctx.fillRect(px, py - 5, 1, 11); } }   // crop marks, except where a label sits
    // the figure label: top-left of the frame, or the first free corner if the big type or a callout sits there; failing
    // that, just outside the frame (a phone's narrow diagrams fill every corner)
    const fig = `FIG. ${String(si).padStart(2, "0")} · ${sc.fig.toUpperCase()}`, fw = ctx.measureText(fig).width + 10;
    const spots = [[X0 + 12, Y0 + 6], [X1 - 12 - fw, Y0 + 6], [X0 + 12, Y1 - 18], [X1 - 12 - fw, Y1 - 18]];
    const inside = ([x]) => x >= FX + 4 && x + fw <= RX - (COMPACT ? 18 : 4);       // never past the screen or under the nav dots
    if (sc.figAt) spots.unshift(spots[sc.figAt]);                       // a scene can prefer another corner (the hero: top right, clear of the head)
    spots.push([X0 + 12, Y0 - 22], [X0 + 12, Y1 + 6], [X0 + 12, Y1 + 26 * U], [X0 + 12, Y0 - 40 * U]);
    const spot = spots.find((p) => inside(p) && !hits(p[0], p[1], fw, 14));
    if (spot) { ctx.fillRect(spot[0], spot[1] + 4, 5, 5); ctx.fillText(fig, spot[0] + 10, spot[1] + 10); occ.push({ x: spot[0], y: spot[1], w: fw, h: 14 }); }
    // callouts: the first one sits on the object (it reads through the ink); the others lead out past its silhouette,
    // so they never drown in the particles — right-top, then left
    if (COMPACT) return;
    const sw = SHAPE_W[sc.shape], shh = SHAPE_H[sc.shape];
    const ow = Math.min(o.h * sw / shh, o.w) * 0.5, oh = Math.min(o.h, o.w * shh / sw) * 0.5, cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    (sc.tags || []).forEach((t, j) => {
      const label = `( ${t.toUpperCase()} )`, lw = ctx.measureText(label).width;
      if (j === 0) {
        const ax = cx + ow * 0.15, ay = cy - oh * 0.2;
        ctx.beginPath(); ctx.arc(ax, ay, 4, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(ax + 3, ay - 3); ctx.lineTo(ax + 30, ay - 26); ctx.lineTo(ax + 44, ay - 26); ctx.stroke();
        ctx.fillText(label, ax + 48, ay - 22);
        return;
      }
      const side = j === 1 ? 1 : -1, ax = cx + side * ow * 0.55, ay = cy + (j === 1 ? -oh * 0.45 : oh * 0.2);
      let ex = cx + side * (ow + 40 * U), ey = ay + (j === 1 ? -36 : 36) * U;
      ex = Math.min(Math.max(ex, FX + 40 + lw), RX - 60 - lw);                       // keep the label inside the frame
      // …and out of the copy and the big figure: pull it in short of them, or else lift / drop it clear
      const lx = (e) => side > 0 ? e + 4 : e - 4 - lw, free = (e, y) => !hits(lx(e), y - 10, lw, 14);
      if (!free(ex, ey)) {
        const r = occ.find((r) => !(lx(ex) > r.x + r.w + PADO || lx(ex) + lw < r.x - PADO || ey - 10 > r.y + r.h + PADO || ey + 4 < r.y - PADO));
        const pulled = side > 0 ? r.x - PADO - 6 - lw - 4 : r.x + r.w + PADO + 6 + lw + 4;
        if (side * (pulled - (ax + side * Math.abs(ey - ay))) > 16 * U && free(pulled, ey)) ex = pulled;
        else for (const dy of [-40, 40, -80, 80, -120, 120]) if (free(ex, ey + dy * U)) { ey += dy * U; break; }
      }
      ctx.beginPath(); ctx.arc(ax, ay, 4, 0, TAU); ctx.stroke();
      const kx = ax + side * Math.abs(ey - ay);                                     // 45° out of the object, then flat to the label
      ctx.beginPath(); ctx.moveTo(ax + side * 3, ay + Math.sign(ey - ay) * 3); ctx.lineTo(kx, ey); ctx.lineTo(ex, ey); ctx.stroke();
      ctx.textAlign = side > 0 ? "left" : "right"; ctx.fillText(label, ex + side * 4, ey + 4); ctx.textAlign = "left";
    });
  }
  /* ---------- Scoutra: the formations' labels (track IDs, boxes, release / reception, checkpoints) ---------- */
  // where a point of a formation lands on screen with the scene at rest (same maths as the particles' own transform)
  const restRot = (sc) => lerp(-0.75, -(Math.PI - 0.75), (1 - (sc.face ?? 1)) / 2);
  function anchorScreen(si, a) {
    const sc = SCENES[si], o = zones(si)[0], sh = sc.shape;
    const Vh = 2 * camera.position.z * TAN, asp = W / H, Vw = Vh * asp;
    const sk = Math.min(o.h / H * Vh / SHAPE_H[sh], o.w / W * Vw / SHAPE_W[sh]);
    let x = a.x, z = a.z;
    if (!FLAT[sh]) { const th = restRot(sc), c = Math.cos(th), s = Math.sin(th); const x2 = x * c + z * s; z = -x * s + z * c; x = x2; }
    const wx = ((o.x + o.w / 2) / W - 0.5) * Vw + x * sk, wy = (0.5 - (o.y + o.h / 2) / H) * Vh + a.y * sk, wz = z * sk;
    const iz = 1 / (camera.position.z - wz) / TAN;
    return { x: (wx * iz / asp * 0.5 + 0.5) * W, y: (0.5 - wy * iz * 0.5) * H, px: sk * iz * 0.5 * H };
  }
  // a detection-style ID tag: a small ink plate with the label cut out of it
  function idTag(ctx, label, x, y, place) {
    const h = Math.round(15 * U), w = Math.round(ctx.measureText(label).width + 10 * U);
    let tx = x, ty = y;
    if (place === "right") { tx = x + 9 * U; ty = y - h / 2; }
    else if (place === "left") { tx = x - 9 * U - w; ty = y - h / 2; }
    else if (place === "above") { tx = x - w / 2; ty = y - h - 6 * U; }
    else if (place === "below") { tx = x - w / 2; ty = y + 6 * U; }
    else if (place === "box") { tx = x; ty = y - h; }
    tx = Math.round(tx); ty = Math.round(ty);
    ctx.fillRect(tx, ty, w, h);
    ctx.globalCompositeOperation = "destination-out"; ctx.textBaseline = "middle"; ctx.textAlign = "left";
    ctx.fillText(label, tx + 5 * U, ty + h / 2 + 0.5 * U);
    ctx.globalCompositeOperation = "source-over"; ctx.textBaseline = "alphabetic";
    occ.push({ x: tx, y: ty, w, h });
  }
  function drawAnchors(sc, si) {
    const ctx = smallCtx, F = FORMS[sc.shape], cmp = sc.kind === "compare";
    ctx.save();
    ctx.font = `400 ${10 * U}px "JetBrains Mono"`; ctx.letterSpacing = "0.4px"; ctx.lineWidth = 1; ctx.strokeStyle = ctx.fillStyle = "#fff";
    const placed = [];
    const anchors = [...F.anchors].sort((a, b) => (a.kind === "point" ? 1 : 0) - (b.kind === "point" ? 1 : 0));   // plain labels first, callouts stack around them
    // a centred label of width w around x, kept inside the side gutters (and clear of the phone's nav dots)
    const clampX = (x, w) => Math.min(Math.max(x, FX + GUT + w / 2), FX + FW - GUT - (COMPACT ? 18 : 0) - w / 2);
    for (const a of anchors) {
      const p = anchorScreen(si, a), label = a.label.toUpperCase();
      if (cmp && p.x < compareX + 4) continue;                         // the structure only shows on the analysed side
      if (a.kind === "box") {
        const bw = Math.round(a.bw * p.px), bh = Math.round(a.bh * p.px), x0 = Math.round(p.x - bw / 2) + 0.5, y0 = Math.round(p.y - bh / 2) + 0.5;
        ctx.strokeRect(x0, y0, bw, bh);
        if (cmp && x0 < compareX + 4) continue;
        idTag(ctx, label, x0 - 0.5, y0 - 0.5, "box");
      } else if (a.kind === "tag") idTag(ctx, label, p.x, p.y, a.side ?? "right");
      else if (a.kind === "point") {
        // [readability] callouts that would collide stack upwards (a longer leader), and stay inside the gutters
        ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, TAU); ctx.stroke();
        const up = a.side !== "below", text = COMPACT ? label : `( ${label} )`, tw = ctx.measureText(text).width, lh = 14 * U;
        const cx = clampX(p.x, tw);
        let lift = 30 * U, ty = 0;
        for (let k = 0; k < 4; k++) {
          ty = p.y + (up ? -1 : 1) * lift + (up ? -6 * U : 12 * U);
          if (!placed.some((r) => cx - tw / 2 < r.x + r.w + 6 && cx + tw / 2 + 6 > r.x && ty - lh < r.y + r.h && ty > r.y)) break;
          lift += lh + 2 * U;
        }
        const ly = p.y + (up ? -1 : 1) * lift;
        ctx.beginPath(); ctx.moveTo(p.x, p.y + (up ? -4 : 4)); ctx.lineTo(p.x, ly); ctx.stroke();
        ctx.textAlign = "center"; ctx.fillText(text, cx, ty); ctx.textAlign = "left";
        const r = { x: cx - tw / 2, y: ty - lh + 3 * U, w: tw, h: lh };
        placed.push(r); occ.push(r, { x: p.x - 3, y: Math.min(p.y, ly), w: 6, h: Math.abs(ly - p.y) });
      } else {
        const tw = ctx.measureText(label).width;
        const lx = a.side === "left" ? Math.max(p.x - 8 * U, FX + GUT + tw) : clampX(p.x, tw), ly = a.side === "left" ? p.y + 3.5 * U : a.side === "above" ? p.y - 8 * U : p.y + 16 * U;
        ctx.textAlign = a.side === "left" ? "right" : "center";
        ctx.fillText(label, lx, ly); ctx.textAlign = "left";
        const r = { x: a.side === "left" ? lx - tw : lx - tw / 2, y: ly - 11 * U, w: tw, h: 14 * U };
        occ.push(r); placed.push(r);
      }
    }
    ctx.restore();
  }
  // two reported figures side by side, each with a rule over it
  function drawStats(sc, c) {
    const ctx = smallCtx, n = sc.stats.length, gap = 24 * U, cw = (c.w - IN - gap * (n - 1)) / n, fs = (COMPACT ? 30 : 44) * U;
    sc.stats.forEach(([v, label], i) => {
      const x = c.x + IN + i * (cw + gap);
      ctx.fillRect(x, c.y, cw, 1);
      ctx.font = `500 ${fs}px "Inter Tight"`; ctx.letterSpacing = `${-0.04 * fs}px`; ctx.textAlign = "left";
      ctx.fillText(v, x, c.y + 14 * U + fs * 0.78);
      ctx.font = `400 ${10 * U}px "JetBrains Mono"`; ctx.letterSpacing = "0.4px";
      let y = c.y + 14 * U + fs * 0.78 + 20 * U;
      for (const l of wrap(ctx, label.toUpperCase(), cw, 99)) { ctx.fillText(l, x, y); y += 13 * U; }
      occ.push({ x, y: c.y, w: cw, h: y - c.y });
    });
  }
  // "Your dose": a two-way switch (bottled / tap) and what the yearly total is made of
  const doseUI = { a: { x: 0, y: 0, w: 0, h: 0 }, b: { x: 0, y: 0, w: 0, h: 0 } };
  function drawDose(sc, c) {
    const fs = 20 * U, h = 40 * U, ow = COMPACT ? Math.min(c.w / 2, 190 * U) : Math.max(110 * U, c.w * 0.36);
    const ctx = smallCtx, x = COMPACT ? c.x + (c.w - ow * 2) / 2 : c.x + IN;   // phones and tablets: the switch sits centred
    let y = c.y + 11;
    ctx.font = `400 ${10 * U}px "JetBrains Mono"`; ctx.letterSpacing = "0.4px"; ctx.textAlign = COMPACT ? "center" : "left";
    ctx.fillText("YOUR DRINKING WATER", COMPACT ? x + ow : x, y); y += 16 * U; ctx.textAlign = "left";
    ctx.lineWidth = 1; ctx.strokeStyle = "#fff";
    ctx.beginPath(); ctx.roundRect(x, y, ow * 2, h, h / 2); ctx.stroke();                     // the pill; the drop inside is in the UI layer
    ctx.font = `500 ${fs}px "Inter Tight"`; ctx.letterSpacing = "-0.3px"; ctx.textAlign = "center";
    ctx.fillText("Bottled", x + ow / 2, y + h / 2 + fs * 0.35); ctx.fillText("Tap", x + ow * 1.5, y + h / 2 + fs * 0.35);
    doseUI.a = { x, y, w: ow, h }; doseUI.b = { x: x + ow, y, w: ow, h };
    y += h + 34 * U;
    // composition of the yearly dose
    const parts = [["FOOD", DOSE.food], ["AIR", DOSE.air], ["WATER", doseShown - DOSE.food - DOSE.air]], total = parts.reduce((a, p) => a + p[1], 0);
    const bw = ow * 2, gap = 4 * U;
    let bx = x, lx = x;                                                   // labels never overlap on narrow screens
    ctx.textAlign = "left"; ctx.font = `400 ${10 * U}px "JetBrains Mono"`; ctx.letterSpacing = "0.4px";
    parts.forEach(([name, val]) => {
      const w = (bw - gap * 2) * val / total;
      ctx.fillRect(bx, y, Math.max(w, 2), 6 * U);
      const label = `${name} ~${Math.round(val / 1000)}K`, tx = Math.max(bx, lx);
      ctx.fillText(label, tx, y + 22 * U); lx = tx + ctx.measureText(label).width + 10 * U;
      bx += w + gap;
    });
  }
  // finale: "Plastic Human" returns over the head; "Plastic" dissolves letter by letter while "Human" grows and settles in the middle
  function drawFinale(sc, c) {
    const ctx = bigCtx, ls = -0.045;
    ctx.font = `500 100px "Inter Tight"`; ctx.letterSpacing = `${ls * 100}px`;
    const wP = ctx.measureText(FIN_A).width / 100, wH = ctx.measureText(FIN_B).width / 100;
    const sz = Math.min(c.w / Math.max(wP, wH), c.h / 1.7);
    const cx = c.x + c.w / 2, gap = sz * 0.84;
    const yP = c.y + c.h / 2 - gap * 0.5 + sz * 0.36, yH = yP + gap;            // baselines of the two centred lines
    // the two words run together like two drops of ink: they slide into each other, soften into one blot (blurred, so the
    // shader's threshold fuses them), "Plastic" drains out of it, and the blot draws itself back up as "Human" alone
    const run = ss(0, 0.45, finaleProg), r2 = run * run * (3 - 2 * run), yM = (yP + yH) / 2;
    const liquid = ss(0.04, 0.32, finaleProg) * (1 - ss(0.42, 0.66, finaleProg)), drain = ss(0.28, 0.56, finaleProg);
    ctx.font = `500 ${sz}px "Inter Tight"`; ctx.letterSpacing = `${ls * sz}px`;
    if (drain < 1) inkText(ctx, FIN_A, cx, lerp(yP, yM, r2), liquid * sz * 0.075, 1 - drain, sz, ls);
    // then "Human" grows and moves to the centre of the frame
    const e = ss(0.55, 0.95, finaleProg), e2 = e * e * (3 - 2 * e);
    const szF = Math.min(FW * 0.5 / wH, H * 0.4 / 0.73), y0 = lerp(yH, yM, r2) - sz * 0.36;
    const s2 = lerp(sz, COMPACT ? sz : szF, e2), hx = lerp(cx, FX + FW / 2, e2), hy = lerp(y0, COMPACT ? c.y + c.h * 0.55 : H / 2, e2);
    drawHuman(hx, hy + s2 * 0.36, s2, liquid * sz * 0.075);
  }
  // centred text, optionally drawn as a blur (its shadow, the canvas thrown far left) so the ink threshold melts it
  // [perf] the finale's "liquid" blur used to be a canvas shadow blur on headline-sized glyphs, rasterised on every frame
  // of the scroll (12–23 ms per upload). Both finale words always share the same blur and are the only things on the big
  // layer, so the type is drawn crisp and the blur is added to the GPU pass the layer gets anyway: two gaussians compose
  // (σ² add), canvas σ = blur / 2, GPU σ = 0.433 × radius — the same image for a fraction of the cost
  let bigLiquid = 0;
  // [perf] the finale words change size on every frame of the scroll, so every frame re-rasterised headline-sized glyphs
  // from their outlines (no glyph cache hit at a new size): ~20 ms a frame. Each word is now rendered once, crisp, into a
  // sprite at a reference size, and drawn scaled — the layer is blurred and thresholded afterwards, so this is invisible
  const sprites = new Map();
  function wordSprite(txt, ls, devPx) {
    const R = Math.max(256, Math.ceil(devPx / 128) * 128), key = txt + "|" + ls + "|" + fontsVer;   // re-render only when it must grow
    let sp = sprites.get(key);
    if (sp && sp.R >= devPx * 0.98) return sp;
    const c = sp ? sp.c : document.createElement("canvas"), x = c.getContext("2d");
    x.font = `500 ${R}px "Inter Tight"`; x.letterSpacing = `${ls * R}px`;
    const m = x.measureText(txt), pad = Math.ceil(R * 0.1);
    const ox = Math.ceil(m.actualBoundingBoxLeft) + pad, oy = Math.ceil(m.actualBoundingBoxAscent) + pad;   // pen origin in the sprite
    c.width = ox + Math.ceil(m.actualBoundingBoxRight) + pad; c.height = oy + Math.ceil(m.actualBoundingBoxDescent) + pad;
    x.font = `500 ${R}px "Inter Tight"`; x.letterSpacing = `${ls * R}px`; x.fillStyle = "#fff"; x.textAlign = "left"; x.textBaseline = "alphabetic";
    x.fillText(txt, ox, oy);
    sp = { c, R, ox, oy, w: m.width };
    sprites.set(key, sp);
    return sp;
  }
  // centred text at size sz (CSS px) with letter-spacing ls (em), optionally melted by a blur (added on the GPU, above)
  function inkText(ctx, txt, x, y, blur, alpha = 1, sz = 0, ls = 0) {
    if (blur > 0.5) bigLiquid = Math.max(bigLiquid, blur);
    if (!sz) { ctx.save(); ctx.textAlign = "center"; ctx.globalAlpha = alpha; ctx.fillText(txt, x, y); ctx.restore(); return; }
    const r = cpr(ctx), sp = wordSprite(txt, ls, sz * r), k = sz * r / sp.R;
    const penX = x * r - (sp.w * k) / 2, penY = y * r;                  // textAlign "center": the advance width is centred on x
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = alpha;
    ctx.drawImage(sp.c, penX - sp.ox * k, penY - sp.oy * k, sp.c.width * k, sp.c.height * k);
    ctx.restore();
  }
  // "Human" is one word across the last two scenes: from the centre of the finale it slides up and stretches
  // across the frame (humanMorph, scrubbed by the transition), never melting, while the ground turns white under it
  function drawHuman(cx, base, size, blur = 0) {
    const ctx = bigCtx, ls = -0.045, m = humanMorph * humanMorph * (3 - 2 * humanMorph), t = humanTop();
    const sz = lerp(size, t.sz, m);
    ctx.font = `500 ${sz}px "Inter Tight"`; ctx.letterSpacing = `${ls * sz}px`;
    inkText(ctx, FIN_B, lerp(cx, t.cx, m), lerp(base, t.base, m), blur, 1, sz, ls);
  }
  // [perf] humanTop() measured the outro's DOM (offsetHeight, getBoundingClientRect, getComputedStyle) and wrote styles on
  // every redraw — a forced layout per frame through the finale. Its geometry only changes with the layout, so it is cached
  let htCache = null, htKey = "";
  function humanTop() {
    const key = W + "|" + H + "|" + FX + "|" + FW + "|" + fontsVer + "|" + outro.scrollHeight;
    if (!htCache || key !== htKey) { htKey = key; htCache = humanTopMeasure(); }
    return { cx: htCache.cx, base: H * 0.075 + htCache.sz * 0.73 - outro.scrollTop, sz: htCache.sz };
  }
  function humanTopMeasure() {   // where it ends up: as wide as the frame, never taller than the room above the sources
    const ctx = bigCtx, ls = -0.045;
    ctx.font = `500 100px "Inter Tight"`; ctx.letterSpacing = `${ls * 100}px`;
    const w100 = ctx.measureText(FIN_B).width / 100, side = COMPACT ? GUT : 28;   // desktop: the header's own 28 px edge
    const box = outro.firstElementChild.nextElementSibling, room = H - H * 0.075 - (outro.querySelector("h2").offsetHeight + box.offsetHeight) - 120 * U;
    const method = box.lastElementChild, mb = method.getBoundingClientRect(), wide = W > 1000;
    const span = wide ? mb.left - FX - side : FW - side * 2;                     // as wide as the two source columns
    const sz = COMPACT ? span / w100 : Math.max(Math.min(span / w100, room / 0.74), 40);   // (on a phone the sources scroll beneath it)
    document.documentElement.style.setProperty("--human-h", Math.round(H * 0.075 + sz * 0.76) + "px");
    if (wide) { const cr = outro.querySelector(".credit"); cr.style.left = mb.left + parseFloat(getComputedStyle(method).paddingLeft) + "px"; cr.style.top = H * 0.075 + sz * 0.22 + "px"; }
    // desktop: the "H"'s ink (not its side bearing) on the header's left edge, like "Plastic Human" above it
    let cx = FX + side - sz * 0.04 + w100 * sz / 2;
    if (!COMPACT) { ctx.font = `500 ${sz}px "Inter Tight"`; ctx.letterSpacing = `${ls * sz}px`; ctx.textAlign = "center"; cx = FX + side + ctx.measureText(FIN_B).actualBoundingBoxLeft; ctx.textAlign = "left"; }
    return { cx, sz };
  }
  // outro: the same "Human", already at the top (or still arriving during the transition); the sources are DOM
  function drawOutroWord() {
    const ctx = bigCtx;
    ctx.font = `500 100px "Inter Tight"`; ctx.letterSpacing = "-4.5px";
    const wH = ctx.measureText(FIN_B).width / 100, szF = Math.min(FW * 0.5 / wH, H * 0.4 / 0.73);   // the finale's final pose
    drawHuman(FX + FW / 2, H / 2 + szF * 0.36, szF);
  }
  // the sources page is laid out by the DOM (links, focus, selection stay real) but painted into the ink layer word by word,
  // so it gets the same ink, scuffs and cursor as every other piece of type
  // the DOM is measured once (word boxes in the outro's own coordinates) and then only redrawn at the current scroll —
  // re-measuring ~200 words on every frame of scrolling made the phone footer stutter
  let outroOps = null, outroOpsKey = "";
  function measureOutro() {
    const ops = [], st = outro.scrollTop, walk = document.createTreeWalker(outro, NodeFilter.SHOW_TEXT), r = document.createRange();
    for (const li of outro.querySelectorAll("li")) { const b = li.getBoundingClientRect(); ops.push({ t: "line", x: b.left, y: b.top + st, w: b.width }); }
    for (const btn of outro.querySelectorAll("button")) { const b = btn.getBoundingClientRect(); ops.push({ t: "pill", x: b.left, y: b.top + st, w: b.width, h: b.height }); }
    const probe = document.createElement("canvas").getContext("2d");
    for (let n; (n = walk.nextNode());) {
      const el = n.parentElement, cs = getComputedStyle(el), fs = parseFloat(cs.fontSize), upper = cs.textTransform === "uppercase";
      const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`, ls = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
      probe.font = font; probe.letterSpacing = ls;
      for (const m of n.data.matchAll(/\S+/g)) {
        r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
        const b = r.getBoundingClientRect();
        if (!b.width) continue;
        // fit each word to the box the DOM gave it — browsers without canvas letterSpacing (older Safari) would otherwise overrun
        const word = upper ? m[0].toUpperCase() : m[0], mw = probe.measureText(word).width, sx = mw > 0 ? Math.min(Math.max(b.width / mw, 0.8), 1.2) : 1;
        ops.push({ t: "word", word, font, ls, x: b.left, y: b.top + st + b.height * 0.5 + fs * 0.36, sx });
      }
    }
    return ops;
  }
  function drawOutroDom() {
    const key = [W, H, outro.scrollHeight, fontsVer].join("|");
    if (!outroOps || key !== outroOpsKey) { outroOps = measureOutro(); outroOpsKey = key; }
    const ctx = smallCtx, st = outro.scrollTop;
    ctx.textBaseline = "alphabetic"; ctx.textAlign = "left"; ctx.lineWidth = 1; ctx.strokeStyle = "#fff";
    let font = "";
    for (const o of outroOps) {
      const y = o.y - st;
      if (y < -60 || y > H + 60) continue;                              // off screen
      if (o.t === "line") ctx.fillRect(o.x, y, o.w, 1);
      else if (o.t === "pill") { ctx.beginPath(); ctx.roundRect(o.x + 0.5, y + 0.5, o.w - 1, o.h - 1, o.h / 2); ctx.stroke(); }   // the hover fill is a liquid drop in the UI layer
      else {
        if (o.font !== font) { font = o.font; ctx.font = o.font; ctx.letterSpacing = o.ls; }
        if (Math.abs(o.sx - 1) < 0.02) ctx.fillText(o.word, o.x, y);
        else { ctx.save(); ctx.translate(o.x, 0); ctx.scale(o.sx, 1); ctx.fillText(o.word, 0, y); ctx.restore(); }
      }
    }
  }
  function drawType(si, numVal, time, v) {
    const sc = SCENES[si], z = zones(si);
    // what changes which layer: both canvases are redrawn together (cheap, CPU), but each is only re-uploaded and
    // re-blurred on the GPU when its own content changed — a ticking number no longer re-sends the copy, and vice versa
    const k = sc.kind, base = si + "|" + W + "x" + H + "|";
    const t30 = Math.round(time * 30);
    const bigK = base + (sc.num ? fmt(numVal, sc.num.dec || 0) : "")
      + (k === "list" ? "|" + listStep : "")
      + (k === "unknowns" ? (listHold < 0.32 ? "|" + t30 + "|" + listHold.toFixed(3) : "|gone") : "")      // the title drifts until it has dissolved
      + (k === "finale" || k === "outro" ? "|" + Math.round(finaleProg * 250) + "|" + Math.round(humanMorph * 250) + "|" + Math.round(outro.scrollTop) : "");
    const smallK = base + (k === "compare" ? Math.round(compareX) : "")
      + (k === "dose" ? Math.round(doseShown / 300) : "") + (k === "unknowns" ? (listHold < 0.32 ? listHold.toFixed(3) : "gone") : "") + (k === "outro" ? "|" + outro.scrollTop : "");
    const changed = (bigK !== typeKey ? 1 : 0) | (smallK !== typeKeyS ? 2 : 0);
    if (!changed) return 0;
    typeKey = bigK; typeKeyS = smallK; occ.length = 0; if (changed & 1) bigLiquid = 0;
    for (const ctx of [bigCtx, smallCtx]) { const r = cpr(ctx); ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, W, H); ctx.fillStyle = "#fff"; ctx.textBaseline = "alphabetic"; ctx.textAlign = "left"; }
    if (sc.kind === "list") drawList(sc, v);
    else if (sc.kind === "unknowns") drawUnknowns(sc, time, v);
    else if (sc.kind === "finale") { drawFinale(sc, z[1]); drawCopy(sc, z[2]); }
    else if (sc.kind === "dose") { drawFigure(sc, z[1], numVal); drawCopy(sc, z[2]); drawDose(sc, z[3]); }
    else if (sc.kind === "outro") { drawOutroWord(); drawOutroDom(); }
    else {
      drawFigure(sc, z[1], numVal);
      if (sc.kind === "drum") { drawCopy(sc, z[2]); drawDrum(sc); }
      else if (sc.kind === "compare") { drawCopy(sc, z[2]); drawCompare(sc); }
      else drawCopy(sc, z[2]);
      if (z[3] && sc.unit) drawUnit(sc, z[3]);
      if (z[4] && sc.stats) drawStats(sc, z[4]);
    }
    drawMicro(sc, si, z);
    if (changed & 1) bigTex = bigPair.flip();
    if (changed & 2) smallTex = smallPair.flip();
    return changed;
  }
  
  /* ---------- UI layer: header + navigation. Never melts, always inverts what is under it ---------- */
  const uiCan = mkCanvas(), uiCtx = uiCan.getContext("2d"); uiCan.__n = "ui";
  let uiTex = canvasTex(uiCan);
  function drawUI(i) {
    const c = uiCtx;
    c.setTransform(PR, 0, 0, PR, 0, 0); c.clearRect(0, 0, W, H);
    c.fillStyle = "#fff"; c.textBaseline = "top"; c.font = `500 ${13 * U}px "Inter Tight"`; c.letterSpacing = `${-0.13 * U}px`;
    const y = 22 * U, L = FX + GUT, Rx = FX + FW - GUT;
    c.textAlign = "left";
    // the sound switch reads as part of the title: "Plastic Human / Sound off" — same type, after a slash
    const tw = c.measureText(BRAND + "  /  ").width, label = soundOn ? "Sound on" : "Sound off", lw = c.measureText(label).width;
    c.fillText(BRAND + "  /  " + label, L, y);
    soundUI = { x: L + tw - 6, y: y - 6, w: lw + 12, h: 13 * U + 12 };
    if (!COMPACT) { c.textAlign = "center"; c.fillText(STRAPLINE, FX + FW / 2, y); }
    c.textAlign = "right"; c.fillText(SCENES[i].route, Rx, y);
    // Scoutra: the way into the analysis workspace mirrors the title's "Brand / Sound off": "Analyze video / <scene>"
    if (analyzeBtn) {
      const sep = "  /  ", rw = c.measureText(SCENES[i].route).width, sw = c.measureText(sep).width, aw = c.measureText(ANALYZE).width;
      if (COMPACT) { c.fillText(ANALYZE, Rx, y + 18 * U); analyzeUI = { x: Rx - aw - 6, y: y + 18 * U - 6, w: aw + 12, h: 13 * U + 12 }; }
      else { c.fillText(ANALYZE + sep, Rx - rw, y); analyzeUI = { x: Rx - rw - sw - aw - 6, y: y - 6, w: aw + 12, h: 13 * U + 12 }; }
    }
    c.font = `400 ${10 * U}px "JetBrains Mono"`; c.letterSpacing = "0.6px";
    if (hintShown) { c.textAlign = "center"; c.fillText("SCROLL", FX + FW / 2, H - 92 * U); }
    c.textAlign = "left";
    // the sound tip types itself out under the switch, stays a moment and erases; it lives in this layer, so it rides along and inverts
    // the sound tip: an ink plate (drawn by the shader) pours out of a drop under the switch; its words are XOR'd, so they read
    // cut out of it, and are only shown where the ink already is. It lives in the fixed layer, so it rides along and inverts
    { const px = 10 * U, ph = 24 * U, full = c.measureText(TIP).width + px * 2;
      tipG = { x0: Math.max(L - px * 0.5, Math.min(L + tw - px, Rx - full)), y0: y + 27 * U, pw: full, ph, px, ax: L + tw + lw / 2, ay: y + 13 * U };
      if (tipCut.b > tipCut.a + 1) {
        c.textBaseline = "middle";   // whole letters only: each one shows once the ink has reached past it
        for (let i = 0, x = tipG.x0 + px; i < TIP.length; i++) {
          const cw = c.measureText(TIP[i]).width;
          if (TIP[i] !== " " && x >= tipCut.a && x + cw <= tipCut.b) c.fillText(TIP[i], x, tipG.y0 + ph / 2 + 0.5 * U);
          x = tipG.x0 + px + c.measureText(TIP.slice(0, i + 1)).width;
        }
        c.textBaseline = "top";
      } }
    uiTex.needsUpdate = true;
  }
  let soundOn = false, soundUI = { x: 0, y: 0, w: 0, h: 0 }, hintShown = false, hintDone = false, hintA = 0;
  const ANALYZE = "Analyze video", analyzeBtn = document.getElementById("analyze-btn"); let analyzeUI = { x: 0, y: 0, w: 0, h: 0 };
  const TIP = "BEST EXPERIENCED WITH SOUND", TIP_IN = 1.1, TIP_HOLD = 3, TIP_OUT = 0.8;
  let tipT0 = -1, tipG = null, tipCut = { a: 0, b: 0 };
  const DROPS = S + 3;   // nav dots + the moving drop, its tail and the hanging droplet
  const dropU = Array.from({ length: DROPS }, () => new THREE.Vector3());
  let tlZoom = 0, navLag = 0, doseVis = 0, doseWaterLive = DOSE.bottled;
  const knob = { x: 0, t: 0, v: 0, init: false }, ob = { x: 0, y: 0, w: 0, h: 0, a: 0, s: 0 };
  // nav: little drops + an active drop with a lagging tail and a hanging droplet; metaballs merge as it passes
  function updateDrops(time, rawDt) {
    navLag += (navPos - navLag) * (1 - Math.exp(-rawDt * 3.5));
    const ix = FX + FW - (W < 700 ? 6 : 22 * U), gap = 16 * U, iy = H / 2 - (S - 1) * gap / 2, ay = iy + navPos * gap, ly = iy + navLag * gap;
    const px = (x, y, r, k) => dropU[k].set(x * PR, (H - y) * PR, r * PR);
    for (let i = 0; i < S; i++) {
      const y = iy + i * gap, near = Math.max(0, 1 - Math.abs(y - ay) / (gap * 1.3));
      px(ix, y, (2.1 + near * 1.3) * U, i);
    }
    const lag = Math.min(Math.abs(ay - ly) / gap, 1);
    px(ix, ay, 4.6 * U, S);                                                     // the drop
    px(ix, ly, (2.2 + lag * 2.2) * U, S + 1);                                   // its tail, stretched while it flows
    px(ix + Math.sin(time * 1.3) * 0.6 * U, ay + (7.5 + Math.sin(time * 2) * 0.8) * U, 1.9 * U, S + 2);   // hanging droplet
    const tlOn = SCENES[uiIdx]?.kind === "unknowns" ? tlEnd.on : 0;                       // timeline's open end: a breathing drop
    { // the scroll hint: a drop that swells and lets a droplet fall, on the first screen only, until the first scroll
      const want = !hintDone && uiIdx === 0 && cur < 0.003 && intro.t > 0.95 && clock.elapsedTime - liveAt > 1.2;
      if (cur > 0.004 && uiIdx >= 0) hintDone = true;
      hintA += ((want ? 1 : 0) - hintA) * (1 - Math.exp(-rawDt * (want ? 2 : 6)));
      const show = hintA > 0.05;
      if (show !== hintShown) { hintShown = show; if (uiIdx >= 0) drawUI(uiIdx); }
      const hx = FX + FW / 2, hy = H - 66 * U, ph = (time * 0.55) % 1, r = hintA * U;
      compMat.uniforms.uHintA.value.set(hx * PR, (H - hy - Math.sin(time * 2.2) * 1.5 * U) * PR, r * (5.2 + Math.sin(time * 2.2) * 0.6) * PR);
      compMat.uniforms.uHintB.value.set(hx * PR, (H - hy - 6 * U - ph * 30 * U) * PR, r * 3.4 * (1 - ph) * PR);
    }
    { // the sound tip: once, just after the intro; turning the sound on drains it early
      const now = clock.elapsedTime, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
      if (tipT0 < 0 && intro.t > 0.95 && liveSet) tipT0 = now + (REDUCED ? 0.3 : 0.8);
      const out = TIP_IN + TIP_HOLD, e = tipT0 < 0 ? -1 : now - tipT0;
      if (soundOn && e >= 0 && e < out) tipT0 = now - out - (1 - ss(0, TIP_IN, e)) * TIP_OUT;
      const p = e < 0 ? 0 : e < out ? ss(0, TIP_IN, e) : 1 - ss(out, out + TIP_OUT, e);
      const T = compMat.uniforms;
      if (p > 0.001 && tipG) {
        const g = tipG, drop = ss(0, 0.3, p), grow = ss(0.2, 1, p), fx = g.x0 + g.pw / 2, cy = g.y0 + g.ph / 2;
        const hw = lerp(g.ph * 0.3, g.pw / 2, grow), hh = g.ph / 2 * ss(0.12, 0.45, p), cx = lerp(g.ax, fx, grow);
        const dr = U * (2.4 + 3.2 * Math.sin(Math.PI * Math.min(1, p * 1.4))) * drop, dy = lerp(g.ay + 4 * U, g.y0 - 3 * U, ss(0, 0.35, p));
        T.uTip.value.set(cx * PR, (H - cy) * PR, hw * PR, hh * PR);
        T.uTipD.value.set(g.ax * PR, (H - dy) * PR, dr * PR);
        T.uTipA.value = 1;
        const cut = hh > g.ph * 0.42 ? { a: Math.round(cx - hw + g.px * 0.6), b: Math.round(cx + hw - g.px * 0.6) } : { a: 0, b: 0 };
        if (cut.a !== tipCut.a || cut.b !== tipCut.b) { tipCut = cut; if (uiIdx >= 0) drawUI(uiIdx); }
      } else if (T.uTipA.value) { T.uTipA.value = 0; tipCut = { a: 0, b: 0 }; if (uiIdx >= 0) drawUI(uiIdx); }
    }
    compMat.uniforms.uTlDrop.value.set(tlEnd.x * PR, (H - tlEnd.y) * PR, tlOn * (1 - tlZoom) * (compMat.uniforms.uR.value > -1 ? 0 : 1) * (5 + Math.sin(time * 1.6) * 1.2) * U * tlEnd.k * PR);   // hands over to the ground ink that pours out of it
    compMat.uniforms.uNavX.value = -1e4;                                // the dot nav is retired: its column is never drawn (a slide counter read as a deck)
    // the switch's knob: a liquid capsule. Over the switch it follows the cursor, otherwise it settles on the chosen option;
    // a slower tail trails behind on a spring, so it stretches, necks and snaps back like a drop
    const onDose = SCENES[uiIdx]?.kind === "dose" ? doseVis : 0, A = doseUI.a, B = doseUI.b, opt = doseWater === "bottled" ? A : B;
    const hw = A.w / 2 - 4 * U, hh = A.h / 2 - 4 * U, cx = (mx + 1) / 2 * W, cy = (my + 1) / 2 * H;
    const over = onDose > 0.5 && pointerIn && cx > A.x - 20 && cx < B.x + B.w + 20 && cy > A.y - 14 && cy < A.y + A.h + 14;
    // desktop: no click needed — the half the cursor is over becomes the choice, and it stays there when the cursor leaves
    if (over) { const w = cx < B.x ? "bottled" : "tap"; if (w !== doseWater) setWater(w); }
    const target = over ? Math.min(Math.max(cx, A.x + A.w / 2), B.x + B.w / 2) : opt.x + opt.w / 2;
    if (!knob.init || onDose < 0.01) { knob.x = knob.t = target; knob.v = 0; knob.init = A.w > 0; }
    const dt = Math.min(rawDt, 1 / 30);
    knob.v += (target - knob.x) * 260 * dt; knob.v *= Math.exp(-dt * 20); knob.x += knob.v * dt;   // springy lead
    knob.t += (knob.x - knob.t) * (1 - Math.exp(-dt * 8));                                           // lazy tail
    // the numbers follow the knob, so hovering already previews the other water; a click just makes it stay
    const kt = Math.min(Math.max((knob.x - (A.x + A.w / 2)) / (B.x - A.x || 1), 0), 1);
    const ktS = Math.abs(kt - Math.round(kt)) < 0.03 ? Math.round(kt) : kt;   // a knob that has (almost) arrived counts as arrived
    doseWaterLive = A.w > 0 ? lerp(DOSE.bottled, DOSE.tap, ktS) : DOSE[doseWater];
    const st = Math.min(Math.abs(knob.x - knob.t) / (hw * 2), 1), ky = (A.y + A.h / 2);
    const sh = ss(0.1, 0.9, onDose);                                                                  // appears/leaves by shrinking, never by fading (two colours)
    const kh = hh * (1 - st * 0.22) * sh, th = hh * (0.85 - st * 0.35) * sh;                                    // thins as it stretches
    compMat.uniforms.uKnob.value.set(knob.x * PR, (H - ky) * PR, hw * (1 - st * 0.1) * sh * PR, kh * PR);
    compMat.uniforms.uKnobTail.value.set(knob.t * PR, (H - ky) * PR, Math.max(hw * 0.7 * sh, th) * PR, th * PR);
    compMat.uniforms.uKnobA.value = sh > 0.02 ? 1 : 0;
    // footer buttons: the same liquid capsule pours into the hovered button (XOR → its label turns white)
    const hot = SCENES[uiIdx]?.kind === "outro" && outro.style.visibility === "visible" ? outroBtns.find((b) => b.matches(":hover")) : null;
    const hb = hot?.getBoundingClientRect(), dt2 = Math.min(rawDt, 1 / 30), q = 1 - Math.exp(-dt2 * 14);
    if (hb) {                                                   // glide to the hovered button (or appear in it)
      if (ob.s < 0.05) Object.assign(ob, { x: hb.x + hb.width / 2, y: hb.y + hb.height / 2, w: hb.width / 2, h: hb.height / 2 });
      ob.x += (hb.x + hb.width / 2 - ob.x) * q; ob.y += (hb.y + hb.height / 2 - ob.y) * q;
      ob.w += (hb.width / 2 - ob.w) * q; ob.h += (hb.height / 2 - ob.h) * q;
    }
    ob.s += ((hb ? 1 : 0) - ob.s) * (1 - Math.exp(-dt2 * (hb ? 16 : 22)));   // leaving: the whole drop shrinks away — no circle left behind
    ob.a = ob.s > 0.03 ? 1 : 0;
    if (ob.a && sh <= 0.02) {
      const kh2 = (ob.h - 1) * ob.s, hw2 = Math.max(ob.w * ob.s, kh2);
      compMat.uniforms.uKnob.value.set(ob.x * PR, (H - ob.y) * PR, hw2 * PR, kh2 * PR);
      compMat.uniforms.uKnobTail.value.set(ob.x * PR, (H - ob.y) * PR, hw2 * PR, kh2 * PR);
      compMat.uniforms.uKnobA.value = 1;
    }
  }
  
  /* ---------- 4. composite: strictly two colours ---------- */
  // grain for the ink edges, baked once into a tiling 256² texture: R fine (~3 px), G coarse (~20 px)
  function makeGrain() {
    const n = 256, d = new Uint8Array(n * n * 4);
    const lat = (g) => { const a = new Float32Array(g * g); for (let i = 0; i < a.length; i++) a[i] = Math.random(); return a; };
    const smooth = (t) => t * t * (3 - 2 * t), lerp = (a, b, t) => a + (b - a) * t;   // (the shared lerp is defined further down)
    const layer = (g, x, y, a) => {   // tileable value noise on a g×g lattice
      const fx = x / n * g, fy = y / n * g, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = smooth(fx - x0), ty = smooth(fy - y0);
      const at = (i, j) => a[((j % g + g) % g) * g + ((i % g + g) % g)];
      return lerp(lerp(at(x0, y0), at(x0 + 1, y0), tx), lerp(at(x0, y0 + 1), at(x0 + 1, y0 + 1), tx), ty);
    };
    const fine = lat(85), coarse = lat(13);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      d[i] = layer(85, x, y, fine) * 255; d[i + 1] = layer(13, x, y, coarse) * 255; d[i + 3] = 255;
    }
    const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  }
  // [readability] the resting state of the big type and of line diagrams. Transitions keep their full melt; these only
  // decide how the ink sits once a scene has settled: a sharper mask and a slightly higher threshold keep counters open
  // and letters apart (was mix 0.7 / threshold 0.35), and the edge grain is calmer (×0.7) without losing the hand-made edge
  const ADMIN_REST = { bigSoftness: 0.32, bigThreshold: 0.45, bigGrain: 0.7 };
  const compMat = sh(`
    uniform sampler2D uVel, uHover, uObj, uObjBlur, uTB, uTBb, uTS, uTSb, uUI;
    uniform vec3 uDrops[${DROPS}];
    uniform float uGA, uGB, uR, uAspect, uTime, uSoft, uObjA, uObjBlue, uMeltT, uMeltB, uMelt, uThresh, uWarp, uBigSoft, uBigTh, uBigGrain;
    uniform float uSBase, uSTh, uSGrain, uScuff, uScuffScale, uSpeck, uScuffSmall, uDivX, uCompare;
    uniform vec2 uOrigin; uniform vec3 uBlue; varying vec2 vUv;
    uniform vec4 uKnob, uKnobTail; uniform float uKnobA;
    uniform vec2 uCovO; uniform float uCov, uHole, uObjXor, uFar, uNavX; uniform vec3 uTlDrop, uHintA, uHintB; uniform vec4 uTip; uniform vec3 uTipD; uniform float uTipA; uniform vec4 uTlBand; uniform sampler2D uTlTex; uniform sampler2D uGrain, uRingTex; uniform vec4 uRing; uniform vec2 uRingCS; uniform float uRingHalf, uOffB, uOffS;
    ${NOISE}
    float aa(float v, float th){ float w = max(fwidth(v), 1e-4) * .9; return smoothstep(th - w, th + w, v); }
    // the same edge with a width measured outside any branch (derivatives inside a per-pixel branch are undefined → seams)
    float aaW(float v, float th, float w){ w = max(w, 1e-4) * .9; return smoothstep(th - w, th + w, v); }
    void main(){
      vec2 uv = vUv + texture2D(uVel, vUv).xy * (.00006 * uWarp);      // the water ripples everything — fully while it moves, barely once it has settled
      float h = clamp(texture2D(uHover, vUv).r, 0., 1.);
      // ground: the next colour spreads from where the object melted, with a liquid, living edge.
      // Between transitions the ground is flat — the two noise octaves are only computed while a front is on screen
      vec2 a = vec2(uAspect, 1.);
      float n = 0.;
      if ((uR > -.25 && uR < uFar) || uCov > -.5) n = snoise(uv * a * 2.2 + uTime * .04) * .6 + snoise(uv * a * 6. - uTime * .05) * .25;
      float inside = uR <= -.25 ? 0. : uR >= uFar ? 1. : 1. - aa(length((uv - uOrigin) * a) + n * .22 * smoothstep(0., .45, uR), uR);   // a small spot is a round drop; the edge gets liquid as it grows
      float v = mix(uGA, uGB, inside);
      // object, swelling towards the cursor
      if (uObjA > 0.) {                                                   // no object on the typographic scenes: skip its two fetches
        vec4 sharp = texture2D(uObj, uv), soft = texture2D(uObjBlur, uv);
        float sm = clamp(uSoft + h * .2, 0., 1.);
        float body = aa(mix(sharp.r, soft.r, sm) * uObjA, uThresh);
        float older = uCompare > .5 && vUv.x < uDivX ? .45 : 1.;      // 2016 side of the divider: less plastic
        float holes = aa(mix(sharp.g, soft.g, sm) * uObjA * older, .75 + smoothstep(0., .5, uMelt) * 3.) * body;   // specks dissolve (crisply) as the object melts
        float g = v;
        v = mix(v, mix(uObjBlue, 1. - g, uObjXor), body);
        v = mix(v, mix(1. - uObjBlue, g, uObjXor), holes);
      }
      // type: ink bleed — blurred mask, low uneven threshold; bleeds further under the cursor and while melting
      // the four type samples come first: where there is no ink at all (most of the screen) nothing else is computed
      vec2 bUv = vUv - vec2(0., uOffB), sUv = vUv - vec2(0., uOffS);     // depth: each type layer can sit a little higher or lower
      float tbS = texture2D(uTB, vec2(bUv.x, 1. - bUv.y)).a, tbB = texture2D(uTBb, bUv).a;   // (canvases are uploaded unflipped)
      float tsS = texture2D(uTS, vec2(sUv.x, 1. - sUv.y)).a, tsB = texture2D(uTSb, sUv).a;
      if (uTlBand.w > 0.) {                                               // the timeline's own band
        float tv = (1. - sUv.y - uTlBand.x) / uTlBand.y;
        if (tv > 0. && tv < 1.) { float ta = texture2D(uTlTex, vec2(sUv.x, tv)).a; tsS = max(tsS, ta); tsB = max(tsB, ta); }
      }
      float ringT = 0.;                                                   // its own layer: it outlives the copy while we dive in
      if (uRing.w > 0.) {                                                 // the drum's ring: turned and scaled here, not redrawn
        vec2 d = vec2(gl_FragCoord.x - uRing.x, uRing.y - gl_FragCoord.y) / uRing.z;   // canvas orientation, undo the dive scale
        vec2 q = vec2(d.x * uRingCS.x - d.y * uRingCS.y, d.x * uRingCS.y + d.y * uRingCS.x);   // undo the turn
        vec2 ruv = q / (2. * uRingHalf) + .5;
        if (ruv.x > 0. && ruv.x < 1. && ruv.y > 0. && ruv.y < 1.) ringT = smoothstep(.35, .6, texture2D(uRingTex, ruv).a) * uRing.w;
      }
      vec4 tw = fwidth(vec4(tbS, tbB, tsS, tsB));                        // edge widths, taken while every pixel still runs together
      float t = 0.;
      if (max(max(tbS, tbB), max(tsS, tsB)) > .01) {
        vec2 gr = texture2D(uGrain, gl_FragCoord.xy / 256.).rg - .5;    // pre-baked grain (was two noise octaves per pixel)
        float grain = gr.x * .044 + gr.y * .07, bGrain = grain * mix(uBigGrain, 1., min(uMeltB * 2., 1.));
        // a reading order across the page: what sits top-left condenses first, the bottom-right last — and leaves in reverse
        float ord = clamp(1. - (vUv.x * .35 + (1. - vUv.y) * .65) + gr.y * .12, 0., 1.);
        float mB = clamp(uMeltB * 1.5 - ord * .5, 0., 1.), mTl = clamp(uMeltT * 1.9 - ord * .9, 0., 1.);   // small copy: a wider reading-order sweep, so it writes itself in line by line
        float mt = min(mTl * 2.5, 1.);
        // type under the cursor gets scuffed: random patches of speckled, worn ink around the letters, fading as the field evaporates
        float patchN = h > .002 ? smoothstep(-.1, .55, snoise(vUv * vec2(uAspect, 1.) * uScuffScale + vec2(uTime * .04, -uTime * .03))) : 0.;
        float scuff = clamp(h * uScuff * max(patchN, .45), 0., 1.);   // never a dead patch: the noise only shapes the wear
        float speck = (fract(sin(dot(floor(gl_FragCoord.xy / uSpeck), vec2(12.9898, 78.233))) * 43758.5453) - .5) * .5 * scuff;
        float mb = clamp(uBigSoft + scuff * .3 + min(mB * 2.5, 1.), 0., 1.);
        float tb = aaW(mix(tbS, tbB, mb), max(uBigTh - scuff * .24 + bGrain + speck, .12) + mB * .36 + smoothstep(.45, .9, mB) * .9, mix(tw.x, tw.y, mb));   // threshold climbs past 1 → strokes dissolve to nothing, still two-colour
        // small copy: the same worn ink, but never in a "dead" patch — wherever the cursor goes the copy answers at once
        float sScuff = clamp(h * uScuff * max(patchN, .55), 0., 1.) * uScuffSmall;
        float sSpeck = speck / max(scuff, 1e-3) * min(sScuff, 1.);
        float ms = clamp(uSBase + sScuff * .3 + mt, 0., 1.);
        float ts = aaW(mix(tsS, tsB, ms), max(uSTh - sScuff * .22 + grain * uSGrain + sSpeck, .1) + mTl * .34 + smoothstep(.45, .9, mTl) * .9, mix(tw.z, tw.w, ms));
        t = max(tb, ts);
      }
      t = max(t, ringT);
      v = mix(v, 1. - v, t);                                              // XOR: type inverts whatever it crosses
      // "back to the start": a flood of ink from the button, then a hole that opens from the centre of the first screen
      if (uCov > -.5) {
        float c1 = 1. - aa(length((uv - uCovO) * a) + n * .22, uCov), c2 = aa(length((uv - vec2(.5)) * a) - n * .22, uHole);
        v = mix(v, 1., c1 * c2);
      }
      // UI on top, also XOR: header + liquid nav (metaball field), crisp, never melted
      vec2 tq = gl_FragCoord.xy - uTlDrop.xy, h1 = gl_FragCoord.xy - uHintA.xy, h2 = gl_FragCoord.xy - uHintB.xy;
      float fld = uTlDrop.z * uTlDrop.z / (dot(tq, tq) + 1.) + uHintA.z * uHintA.z / (dot(h1, h1) + 1.) + uHintB.z * uHintB.z / (dot(h2, h2) + 1.);
      if (abs(gl_FragCoord.x - uNavX) < 60.) {                            // the nav's metaballs only live in their own column
        for (int i = 0; i < ${DROPS}; i++) { vec3 d = uDrops[i]; vec2 q = gl_FragCoord.xy - d.xy; fld += d.z * d.z / (dot(q, q) + 1.); }
      }
      float ui = max(smoothstep(.8, 1.25, fld), texture2D(uUI, vec2(vUv.x, 1. - vUv.y)).a);   // fixed edge width: the field is steep, fwidth would over-blur
      if (uKnobA > 0.) {   // the switch's knob: a capsule with a trailing body, melted together like one drop of ink
        vec2 q1 = abs(gl_FragCoord.xy - uKnob.xy) - uKnob.zw + uKnob.w;
        float d1 = length(max(q1, 0.)) + min(max(q1.x, q1.y), 0.) - uKnob.w;
        vec2 q2 = abs(gl_FragCoord.xy - uKnobTail.xy) - uKnobTail.zw + uKnobTail.w;
        float d2 = length(max(q2, 0.)) + min(max(q2.x, q2.y), 0.) - uKnobTail.w;
        float k = uKnob.w * 1.2, h = clamp(.5 + .5 * (d2 - d1) / k, 0., 1.);
        float d = mix(d2, d1, h) - k * h * (1. - h);                       // smooth union: a neck forms between them
        ui = max(ui, (1. - smoothstep(-.8, .8, d)) * uKnobA);
      }
      if (uTipA > 0.) {    // the sound tip: a capsule of ink melted onto the drop it poured out of
        vec2 q = abs(gl_FragCoord.xy - uTip.xy) - uTip.zw + uTip.w;
        float d1 = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uTip.w;
        float d2 = length(gl_FragCoord.xy - uTipD.xy) - uTipD.z;
        float k = max(uTip.w, uTipD.z) * 1.1 + 1., h = clamp(.5 + .5 * (d2 - d1) / k, 0., 1.);
        float d = mix(d2, d1, h) - k * h * (1. - h);
        ui = abs(ui - (1. - smoothstep(-.8, .8, d)));                    // XOR with the UI layer: its words read cut out of the ink
      }
      v = mix(v, 1. - v, ui);
      gl_FragColor = vec4(mix(vec3(1.), uBlue, v), 1.);
    }`,
    { uVel: { value: null }, uHover: { value: null }, uObj: { value: null }, uObjBlur: { value: blurB.texture },
      uTB: { value: bigTex }, uTBb: { value: tbB.texture }, uTS: { value: smallTex }, uTSb: { value: tsB.texture }, uUI: { value: uiTex }, uDrops: { value: dropU }, uKnob: { value: new THREE.Vector4() }, uKnobTail: { value: new THREE.Vector4() }, uKnobA: { value: 0 }, uCovO: { value: new THREE.Vector2(0.5, 0.5) }, uCov: { value: -1 }, uHole: { value: -1 }, uObjXor: { value: 0 }, uFar: { value: 3 }, uNavX: { value: 0 }, uTlDrop: { value: new THREE.Vector3() }, uHintA: { value: new THREE.Vector3() }, uHintB: { value: new THREE.Vector3() }, uTip: { value: new THREE.Vector4() }, uTipD: { value: new THREE.Vector3() }, uTipA: { value: 0 }, uTlBand: { value: new THREE.Vector4() }, uTlTex: { value: null }, uGrain: { value: makeGrain() }, uRingTex: { value: null }, uRing: { value: new THREE.Vector4() }, uRingCS: { value: new THREE.Vector2(1, 0) }, uRingHalf: { value: 1 }, uOffB: { value: 0 }, uOffS: { value: 0 },
      uGA: { value: 0 }, uGB: { value: 1 }, uR: { value: -1 }, uAspect: { value: W / H }, uTime: { value: 0 },
      uSoft: { value: 0.8 }, uWarp: { value: 1 }, uBigSoft: { value: ADMIN_REST.bigSoftness }, uBigTh: { value: ADMIN_REST.bigThreshold }, uBigGrain: { value: ADMIN_REST.bigGrain }, uObjA: { value: 0 }, uObjBlue: { value: 1 }, uMeltT: { value: 1 }, uMeltB: { value: 1 }, uMelt: { value: 0 }, uThresh: { value: 0.16 },
      uSBase: { value: 0.4 }, uSTh: { value: 0.42 }, uSGrain: { value: 0.6 }, uScuff: { value: 1 }, uScuffSmall: { value: 1 }, uScuffScale: { value: 7 }, uSpeck: { value: 1.2 }, uDivX: { value: 0.5 }, uCompare: { value: 0 },
      uOrigin: { value: new THREE.Vector2(0.5, 0.5) }, uBlue: { value: new THREE.Color(BLUE_HEX) } });
  
  /* ---------- admin: tune the cursor on small copy (values persist in this browser) ---------- */
  const ADMIN_DEFAULTS = {
    inkSoftness: 0.1,       // resting softness of small letters (low = in focus; the cursor still bleeds them)
    inkThreshold: 0.42,     // resting weight (lower = bolder)
    edgeRoughness: 0.14,    // uneven ink edge at rest
    blur: 0.9,              // blur radius of the small-type ink, px
    cursorRadius: 0.004,    // size of the cursor's influence (shared with big type)
    cursorStrength: 0.2,      // how fast the influence builds (shared)
    cursorFade: 0.3,        // how fast it evaporates (shared)
    scuff: 2,               // big type: how worn the ink gets under the cursor
    scuffPatches: 7,        // big type: size of the worn patches (higher = smaller, more of them)
    scuffGrain: 0.5,        // big type: speck size, px
    scuffSmall: 1.2,        // small copy: scuff strength relative to big type (as before — only the resting state got sharper)
  };
  const ADMIN = { ...ADMIN_DEFAULTS };
  try { Object.assign(ADMIN, JSON.parse(localStorage.getItem("ph-admin-v3") || "{}")); } catch (e) {}
  let gui = null;
  async function openAdmin() {   // lil-gui is only fetched the first time the panel is opened
    if (gui) { gui.show(gui._hidden); return; }
    const { GUI } = await import("lil-gui");
    gui = new GUI({ title: "Type × cursor" });
    const save = () => { try { localStorage.setItem("ph-admin-v3", JSON.stringify(ADMIN)); } catch (e) {} };
    const f1 = gui.addFolder("Small copy");
    f1.add(ADMIN, "inkSoftness", 0, 1, 0.01).name("ink softness").onChange(save);
    f1.add(ADMIN, "inkThreshold", 0.2, 0.6, 0.005).name("ink weight (low = bold)").onChange(save);
    f1.add(ADMIN, "edgeRoughness", 0, 2, 0.05).name("edge roughness").onChange(save);
    f1.add(ADMIN, "blur", 0, 6, 0.1).name("ink blur, px").onChange(save);
    const f3 = gui.addFolder("Scuffs (all type)");
    f3.add(ADMIN, "scuff", 0, 2, 0.05).name("amount").onChange(save);
    f3.add(ADMIN, "scuffPatches", 1, 20, 0.5).name("patches (high = small)").onChange(save);
    f3.add(ADMIN, "scuffGrain", 0.5, 4, 0.1).name("speck size, px").onChange(save);
    f3.add(ADMIN, "scuffSmall", 0, 2, 0.05).name("on small copy (×)").onChange(save);
    const f2 = gui.addFolder("Cursor field (also big type & 3D)");
    f2.add(ADMIN, "cursorRadius", 0.002, 0.04, 0.001).name("radius").onChange(save);
    f2.add(ADMIN, "cursorStrength", 0, 3, 0.05).name("strength").onChange(save);
    f2.add(ADMIN, "cursorFade", 0.2, 5, 0.05).name("fade speed").onChange(save);
    gui.add({ copy() { const t = JSON.stringify(ADMIN, null, 2); navigator.clipboard?.writeText(t); console.log(t); } }, "copy").name("copy values");
    gui.add({ reset() { Object.assign(ADMIN, ADMIN_DEFAULTS); save(); gui.controllersRecursive().forEach((c) => c.updateDisplay()); } }, "reset").name("reset");
    gui.domElement.style.zIndex = 10;
  }
  addEventListener("keydown", (e) => { if (e.key === "`" || e.key === "~") openAdmin(); }, { signal });   // ` toggles the panel
  
  /* ---------- ambient sound: off until asked for. Light and airy rather than low — a soft high chord in open fifths (no
     bass, nothing to tire the ear), a breath of filtered air that rises with the scroll, and a single quiet water drop
     whenever a new scene arrives ---------- */
  const sound = (() => {
    let ac = null, master, pad, padF, air, airF;
    const DROP = [587.33, 659.25, 783.99, 880, 987.77, 1174.66];      // D major pentatonic, high: drops, not notes
    function build() {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = 0;
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -30; comp.ratio.value = 3;   // keeps the drops gentle
      master.connect(comp).connect(ac.destination);
      // the pad: D4, A4, E5 (open fifths) — sines, slightly detuned pairs, each breathing on its own slow cycle
      padF = ac.createBiquadFilter(); padF.type = "lowpass"; padF.frequency.value = 2400; padF.Q.value = 0.3;
      pad = ac.createGain(); pad.gain.value = 0.05; padF.connect(pad).connect(master);
      [[293.66, 0.5], [440, 0.42], [659.25, 0.26]].forEach(([f, g], i) => {
        const v = ac.createGain(); v.gain.value = 0; v.connect(padF);
        for (const d of [-5, 5]) { const o = ac.createOscillator(); o.type = "sine"; o.frequency.value = f; o.detune.value = d; o.connect(v); o.start(); }
        const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.035 + i * 0.017; lg.gain.value = g * 0.5;
        v.gain.value = g * 0.5; lfo.connect(lg).connect(v.gain); lfo.start();
      });
      // air: white noise, high-passed and gently band-limited — a breath, not a rumble
      const len = ac.sampleRate * 3, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const hp = ac.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1400;
      airF = ac.createBiquadFilter(); airF.type = "lowpass"; airF.frequency.value = 3200;
      air = ac.createGain(); air.gain.value = 0.004; src.connect(hp).connect(airF).connect(air).connect(master); src.start();
    }
    function drop() {                                                    // a soft sine "plink" with a quick fall and a faint echo
      if (!ac || !soundOn) return;
      const t = ac.currentTime, f = DROP[Math.floor(Math.random() * DROP.length)];
      for (const [delay, level] of [[0, 0.07], [0.32, 0.025]]) {
        const o = ac.createOscillator(), g = ac.createGain(); o.type = "sine";
        o.frequency.setValueAtTime(f * 1.04, t + delay); o.frequency.exponentialRampToValueAtTime(f, t + delay + 0.08);
        g.gain.setValueAtTime(0, t + delay); g.gain.linearRampToValueAtTime(level, t + delay + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + delay + 1.4);
        o.connect(g).connect(master); o.start(t + delay); o.stop(t + delay + 1.5);
      }
    }
    return {
      set(on) {
        if (on && !ac) build();
        if (!ac) return;
        if (on) ac.resume();
        master.gain.cancelScheduledValues(ac.currentTime);
        master.gain.setTargetAtTime(on ? 0.5 : 0, ac.currentTime, on ? 0.8 : 0.25);
        if (!on) setTimeout(() => { if (!soundOn && ac) ac.suspend(); }, 1200);
      },
      // per frame: scrolling and transitions lift the air a little; the pad is a touch brighter while a scene rests
      update(speed, moving, settled) {
        if (!ac || !soundOn) return;
        const t = ac.currentTime;
        air.gain.setTargetAtTime(0.004 + Math.min(speed, 2) * 0.012 + (moving ? 0.006 : 0), t, 0.3);
        airF.frequency.setTargetAtTime(2600 + Math.min(speed, 2) * 1400, t, 0.4);
        padF.frequency.setTargetAtTime(1600 + settled * 1400, t, 1.2);
      },
      drop,
      pause(p) { if (ac && soundOn) p ? ac.suspend() : ac.resume(); },
    };
  })();
  const soundBtn = document.getElementById("sound-btn");
  soundBtn.addEventListener("click", () => {
    soundOn = !soundOn; sound.set(soundOn);
    soundBtn.setAttribute("aria-pressed", soundOn); soundBtn.textContent = soundOn ? "Sound on" : "Sound off";
    if (uiIdx >= 0) drawUI(uiIdx);
  });
  document.addEventListener("visibilitychange", () => sound.pause(document.hidden), { signal });
  onAbort(() => { if (soundOn) { soundOn = false; sound.set(false); } });
  
  /* ---------- the dose switch and the outro buttons ---------- */
  const doseBtns = document.getElementById("dose-btns"), btnBottled = document.getElementById("btn-bottled"), btnTap = document.getElementById("btn-tap");
  const outro = document.getElementById("outro"), outroBtns = [...outro.querySelectorAll("button")];
  function setWater(w) {
    doseWater = w;
    btnBottled.setAttribute("aria-checked", w === "bottled"); btnTap.setAttribute("aria-checked", w === "tap");
  }
  btnBottled.addEventListener("click", () => setWater("bottled"));
  btnTap.addEventListener("click", () => setWater("tap"));
  const cover = { r: -1, h: -1, k: 0 };
  document.getElementById("btn-top").addEventListener("click", (e) => {
    if (cover.r > -1) return;
    const b = e.currentTarget.getBoundingClientRect(), cu = compMat.uniforms, far = Math.hypot(W / H, 1) + 0.5;
    cu.uCovO.value.set((b.x + b.width / 2) / W, 1 - (b.y + b.height / 2) / H);
    cover.r = -0.3; cover.h = -0.3;
    gsap.timeline({ onComplete: () => { cover.r = cover.h = -1; } })
      .to(cover, { r: far * 1.3, duration: 1.3, ease: "power2.in" })
      .add(() => {                                                    // under the ink: back to the top, the first screen resets
        lenis.scrollTo(0, { immediate: true, force: true });
        target = cur = 0; intro.t = 0;
      })
      .to(cover, { h: far, duration: 1.6, ease: "power2.inOut" }, "+=0.25")
      .to(intro, { t: 1, duration: 1.8, ease: "power2.out" }, "<0.2");
  });
  document.getElementById("btn-share").addEventListener("click", async (e) => {
    const data = { title: BRAND, text: STRAPLINE + " from a single camera", url: location.href.split("?")[0] };
    try { if (navigator.share) await navigator.share(data); else { await navigator.clipboard.writeText(data.url); e.target.textContent = "Link copied"; } } catch (err) {}
  });
  
  /* ---------- scroll → continuous progress ---------- */
  let target = 0, cur = 0, vel = 0, velS = 0;
  const mainTrigger = ScrollTrigger.create({
    trigger: "#scroll", start: "top top", end: "bottom bottom",
    onUpdate: (s) => { target = s.progress; vel = gsap.utils.clamp(-3, 3, s.getVelocity() / 1500); if (!settling) { lastMove = performance.now(); lastDir = Math.sign(vel) || lastDir; } },
  });
  // C: nobody is left looking at a half-dissolved scene — once the scroll comes to rest inside a transition, the page
  // glides on (in the direction it was going, unless it had barely started) to the next scene, or back to the last one
  onAbort(() => mainTrigger.kill());
  let lastMove = 0, lastDir = 1, settling = false;
  function settle(k, f) {
    if (REDUCED || settling || f <= 0.03 || f >= 0.97 || performance.now() - lastMove < 280 || Math.abs(target - cur) > 0.0006) return;
    const fwd = lastDir > 0 ? f > 0.07 : f > 0.93;                     // follow the way the reader was going, unless they had barely moved
    const x = HOLDS.slice(0, k + 1).reduce((a, b) => a + b, 0) + k + (fwd ? 1 : 0);
    settling = true;
    lenis.scrollTo(x / TOTAL * (document.getElementById("scroll").offsetHeight - innerHeight), {
      duration: 0.9 + Math.abs((fwd ? 1 : 0) - f) * 0.6, easing: (t) => 1 - Math.pow(1 - t, 3),
      onComplete: () => { settling = false; lastMove = performance.now(); },
    });
  }
  // keyboard: ↓ → space PageDown go to the next scene (long scenes get a stop at their end too), ↑ ← PageUp back, Home / End
  const KEY_STOPS = HOLDS.flatMap((h, j) => {
    const s0 = HOLDS.slice(0, j).reduce((a, b) => a + b, 0) + j;
    return h >= 0.8 ? [s0, s0 + h * 0.94] : [s0];                     // each scene's start; long ones get a stop at their end too
  });
  addEventListener("keydown", (e) => {
    const t = e.target, typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.key === " " || e.key === "Enter") && t && /^(BUTTON|A)$/.test(t.tagName)) return;   // let buttons and links work
    const next = ["ArrowDown", "ArrowRight", "PageDown"].includes(e.key) || (e.key === " " && !e.shiftKey);
    const prev = ["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key) || (e.key === " " && e.shiftKey);
    const x = cur * TOTAL;
    let goal = null;
    if (next) goal = KEY_STOPS.find((p) => p > x + 0.03);
    else if (prev) goal = [...KEY_STOPS].reverse().find((p) => p < x - 0.03);
    else if (e.key === "Home") goal = KEY_STOPS[0];
    else if (e.key === "End") goal = KEY_STOPS[KEY_STOPS.length - 1];
    if (goal == null) return;                                            // (past the last stop: the browser scrolls the sources itself)
    e.preventDefault();
    settling = true;
    lenis.scrollTo(goal / TOTAL * (document.getElementById("scroll").offsetHeight - innerHeight), {
      duration: REDUCED ? 0.01 : 1.1 + Math.min(Math.abs(goal - x), 2) * 0.35, easing: (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2),
      onComplete: () => { settling = false; lastMove = performance.now(); },
    });
  }, { signal });
  // the brain's divider on touch screens: a sideways drag over the brain moves it (and stays where it is let go);
  // an up-down drag still scrolls the page
  let cmpTouch = null, cmpHold = null;
  addEventListener("touchstart", (e) => {
    cmpTouch = null;
    if (SCENES[typeShown]?.kind !== "compare" || e.touches.length > 1) return;
    const t = e.touches[0], o = zones(typeShown)[0];
    if (t.clientY > o.y - 30 && t.clientY < o.y + o.h + 30) cmpTouch = { x0: t.clientX, y0: t.clientY, mode: 0 };
  }, { passive: true, signal });
  addEventListener("touchmove", (e) => {
    if (!cmpTouch) return;
    const t = e.touches[0], dx = t.clientX - cmpTouch.x0, dy = t.clientY - cmpTouch.y0;
    if (!cmpTouch.mode && Math.hypot(dx, dy) > 6) cmpTouch.mode = Math.abs(dx) > Math.abs(dy) ? 1 : 2;
    if (cmpTouch.mode === 1) { e.preventDefault(); cmpHold = t.clientX; }
  }, { passive: false, signal });
  addEventListener("touchend", () => { cmpTouch = null; }, { passive: true, signal });
  for (const ev of ["wheel", "touchstart", "pointerdown"]) addEventListener(ev, () => { if (settling && !detent.on) { settling = false; lenis.stop(); lenis.start(); } }, { passive: true, signal });
  // detents: screens that one flick must not carry you past. The questions of "What we don't know yet" open a long scene
  // (the timeline grows out of them), so momentum used to blur them away at once; a gesture that crosses one is caught there,
  // the rest of its momentum swallowed, and the next gesture goes on
  const DETENTS = SCENES.flatMap((sc, j) => sc.kind === "unknowns" ? [HOLDS.slice(0, j).reduce((a, b) => a + b, 0) + j + HOLDS[j] * 0.01] : []);
  const detent = { on: false, from: 0, lastIn: -1e9, glide: false, end: 0 };
  const scrollPx = (x) => x / TOTAL * (document.getElementById("scroll").offsetHeight - innerHeight);
  for (const ev of ["wheel", "touchstart", "touchmove"]) addEventListener(ev, (e) => {
    const now = performance.now();
    if (ev !== "touchmove" && (ev === "touchstart" || now - detent.lastIn > 220) && !detent.on) detent.from = lenis.targetScroll;   // a new gesture
    detent.lastIn = now;
  }, { passive: true, signal });
  lenis.on("scroll", () => {
    if (detent.on || REDUCED || performance.now() - detent.lastIn > 400) return;   // only a live wheel / touch gesture (not keys, links, the back-to-top)
    const a = detent.from, b = lenis.targetScroll, slack = scrollPx(0.04);
    for (const x of DETENTS) {
      const p = scrollPx(x);
      if (Math.abs(a - p) > slack && (a - p) * (b - p) < 0) {            // this gesture has just carried the page across it
        detent.on = detent.glide = settling = true; lenis.stop();
        lenis.scrollTo(p, { force: true, duration: 0.9, easing: (t) => 1 - Math.pow(1 - t, 3), onComplete: () => { detent.glide = false; detent.end = performance.now(); } });
        // let go once the glide is done and the flick has died out — or soon after anyway: a trackpad sends one stream of events
        // with no gap between a flick's momentum and the next swipe, and waiting for silence would hold the page there for good
        const release = () => {
          const now = performance.now();
          if (detent.glide || (now - detent.lastIn < 200 && now - detent.end < 450)) return void setTimeout(release, 50);
          detent.on = settling = false; detent.from = p; lenis.start(); lastMove = performance.now();
        };
        setTimeout(release, 300);
        return;
      }
    }
  });
  
  /* ---------- input ---------- */
  let prevPt = null;
  let mx = 0, my = 0, smx = 0, smy = 0, lastPt = null, pointerIn = false, moveAmt = 0;
  let spinA = 0, spinV = 0.06; const SPIN_V = 0.06;   // the objects' own slow turn (rad/s), braked near the cursor
  let curPt = null, cvx = 0, cvy = 0;   // the cursor as the ink sees it: lightly smoothed, with its velocity (screen heights / s)
  addEventListener("pointermove", (e) => {
    pointerIn = true;
    mx = e.clientX / W * 2 - 1; my = e.clientY / H * 2 - 1;
    const p = { x: e.clientX / W, y: 1 - e.clientY / H };
    if (lastPt) {
      const dx = p.x - lastPt.x, dy = p.y - lastPt.y;
      moveAmt = Math.min(moveAmt + Math.hypot(dx, dy) * 6, 1);
      if (Math.abs(dx) + Math.abs(dy) > 0.0005) splat(p.x, p.y, dx * 1800, dy * 1800, 0.0015);
    }
    lastPt = p;
  }, { signal });
  document.documentElement.addEventListener("pointerleave", () => { pointerIn = false; }, { signal });
  function relayout() {
    W = innerWidth; H = innerHeight; frameCalc();
    renderer.setPixelRatio(PR);
    renderer.setSize(W, H);
    rtDen.setSize(...half()); objInk.setSize(...half());
    [blurA, blurB, tbA, tbB].forEach((rt) => rt.setSize(...half())); [tsA, tsB].forEach((rt) => rt.setSize(...full())); [tsHA, tsHB].forEach((rt) => rt.setSize(...half()));
    bigCan.width = Math.round(W * PR * BIG_S); bigCan.height = Math.round(H * PR * BIG_S); smallCan.width = W * PR; smallCan.height = H * PR;
    bigPair.dispose(); smallPair.dispose(); bigPair = texPair(bigCan); smallPair = texPair(smallCan); bigTex = bigPair.tex; smallTex = smallPair.tex;
    typeKey = typeKeyS = lastBlurKey = lastBlurKeyS = ringKey = tlKey = ""; zoneCache.length = 0;
    uiCan.width = W * PR; uiCan.height = H * PR; uiTex.dispose(); uiTex = canvasTex(uiCan); compMat.uniforms.uUI.value = uiTex;
    if (uiIdx >= 0) drawUI(uiIdx);
    camera.aspect = W / H; camera.updateProjectionMatrix();
  }
  // [perf] a window drag fires dozens of resize events per frame: re-allocate the targets and canvases once per frame at most
  let relayoutQueued = false;
  addEventListener("resize", () => { if (relayoutQueued) return; relayoutQueued = true; requestAnimationFrame(() => { relayoutQueued = false; if (!signal.aborted) relayout(); }); }, { signal });
  // the web fonts load without blocking the page: when they land, everything drawn with a fallback is drawn again
  {
    const redrawType = () => { fontsVer++; typeKey = typeKeyS = lastBlurKey = lastBlurKeyS = ringKey = tlKey = ""; if (uiIdx >= 0) drawUI(uiIdx); };
    const FACES = ['500 20px "Inter Tight"', '400 20px "Inter Tight"', '400 11px "JetBrains Mono"'];
    const ready = () => FACES.every((f) => document.fonts.check(f));
    if (document.fonts && !ready()) {                                   // (the "loadingdone" event is unreliable in Safari: poll)
      let tries = 0;
      const poll = setInterval(() => {
        if (signal.aborted) { clearInterval(poll); return; }
        FACES.forEach((f) => document.fonts.load(f).catch(() => {}));
        if (ready()) { clearInterval(poll); redrawType(); } else if (++tries > 60) clearInterval(poll);
      }, 250);
    }
  }
  
  /* ---------- loop ---------- */
  const lerp = (a, b, t) => a + (b - a) * t;
  const ss = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
  const clock = new THREE.Clock();
  let ambient = 0, uiIdx = -1;
  // compile the shaders now, in the background where the browser can (KHR_parallel_shader_compile), while the preloader
  // turns — the big composite shader used to be compiled on the first frame, a visible hitch, worst in Safari
  const warmUp = (async () => {
    try {
      const sc = new THREE.Scene();
      for (const m of [compMat, blurMat, objInkMat, scaleMat, splatMat, advectMat, divergenceMat, curlMat, vorticityMat, pressureMat, gradMat]) sc.add(new THREE.Mesh(quadMesh.geometry, m));
      await renderer.compileAsync(sc, quadCam);
      await renderer.compileAsync(objScene, camera);
    } catch (e) {}
  })();
  await Promise.race([
    Promise.all([warmUp, ...['500 100px "Inter Tight"', '400 11px "JetBrains Mono"'].map((f) => document.fonts.load(f))]).catch(() => {}),
    new Promise((r) => setTimeout(r, 5000)),                            // the fonts are local and preloaded: this only guards a broken network
  ]);
  if (signal.aborted) return;
  const intro = { t: 0 };
  // [perf] the summary page's DOM is measured (for painting it into the ink) the first time it shows: ~60–80 ms of layout
  // reads in the middle of the last transition. It is laid out all along (only hidden), so measure it while the page idles
  setTimeout(() => (window.requestIdleCallback || ((f) => setTimeout(f, 1)))(() => {
    if (signal.aborted) return;
    try { humanTop(); outroOps = measureOutro(); outroOpsKey = [W, H, outro.scrollHeight, fontsVer].join("|"); } catch (e) {}
  }, { timeout: 4000 }), 3000);
  // ?at=N opens straight on scene N (mid-hold), no intro — used for review screenshots
  const atScene = new URLSearchParams(location.search).get("at");
  if (atScene !== null) {
    const [atS, atH] = atScene.split("_");                                   // 8_0.2 = scene 8, 20% into its hold
    const n = Math.max(0, Math.min(S - 1, Math.floor(+atS))), fr = +atS - n, hf = atH !== undefined ? +atH : 0.5;   // 3 = mid-hold of scene 3, 3.3 = 30% into the transition 3→4
    const x = HOLDS.slice(0, n).reduce((a, b) => a + b, 0) + n + (fr > 0 ? HOLDS[n] + fr : HOLDS[n] * hf);
    target = cur = x / TOTAL; intro.t = 1;
    const atPx = target * (document.getElementById("scroll").offsetHeight - innerHeight);
    window.scrollTo(0, atPx); lenis.scrollTo(atPx, { immediate: true, force: true });   // (both, so a wheel afterwards starts from here)
  } else window.PH_LOAD.finish().then(() => gsap.to(intro, { t: 1, duration: 1.8, ease: "power2.out" }));   // the first screen appears as the preloader melts
  function setUI(i) {
    if (i === uiIdx) return; uiIdx = i;
    document.getElementById("h-obj").textContent = SCENES[i].route;
    sound.drop();
    drawUI(i);
  
  }
  
  let slowT = 0, fastT = 0, stepsDown = 0, liveAt = 0, frameAvg = 1 / 60;
  // [perf] the GPU's own time per frame, where the browser can measure it (EXT_disjoint_timer_query_webgl2: Chrome, Edge,
  // Firefox desktop). It sees a weak GPU even when vsync hides it (a 30 fps cap, a 120 Hz display), so the resolution step
  // below reacts to real load instead of guessing from frame intervals. No extension (Safari): the old frame-time rule.
  const gpuT = (() => { const ext = !SOFT && gl0.getExtension("EXT_disjoint_timer_query_webgl2"); if (!ext) return null;
    const pool = [], live = []; let open = null, avg = 0, n = 0;
    return {
      begin() { if (open) return; open = pool.pop() || gl0.createQuery(); gl0.beginQuery(ext.TIME_ELAPSED_EXT, open); },
      end() {
        if (open) { gl0.endQuery(ext.TIME_ELAPSED_EXT); live.push(open); open = null; }
        const disjoint = gl0.getParameter(ext.GPU_DISJOINT_EXT);
        while (live.length && gl0.getQueryParameter(live[0], gl0.QUERY_RESULT_AVAILABLE)) {
          const q = live.shift(), ns = gl0.getQueryParameter(q, gl0.QUERY_RESULT); pool.push(q);
          if (!disjoint) { const ms = ns / 1e6; avg = n++ ? avg + (ms - avg) * 0.05 : ms; }
        }
        if (live.length > 8) pool.push(...live.splice(0, live.length - 8));
      },
      get ms() { return n > 30 ? avg : 0; },
      reset() { n = 0; },
    }; })();
  onAbort(() => { if (gpuT) gpuT.reset(); });
  // ?prof: per-section CPU time of the frame, read with window.__prof() (stays off otherwise)
  const PROF = new URLSearchParams(location.search).has("prof"), profT = {};
  let profLast = 0;
  const mark = PROF ? (name) => { const now = performance.now(); profT[name] = (profT[name] || 0) + now - profLast; profLast = now; } : () => {};
  if (PROF) window.__prof = () => { const o = { ...profT }; for (const k in profT) profT[k] = 0; return o; };
  if (PROF) window.__gpu = () => (gpuT ? +gpuT.ms.toFixed(2) : null);
  // style writes are cached: assigning the same value every frame still makes the browser re-check styles
  const styleCache = new WeakMap();
  function setStyle(el, prop, val) { let c = styleCache.get(el); if (!c) styleCache.set(el, (c = {})); if (c[prop] !== val) { c[prop] = val; el.style[prop] = val; } }
  let typeShown = -1, meltBd = 1, meltTd = 1, liveSet = false, softSkip = 0, softBusy = 12, warmed = false, posterEl = document.getElementById("poster");
  function frame() {
    if (signal.aborted) return;
    // under the preloader the site renders one frame (to compile its shaders) and then waits until the ring opens
    if (warmed && window.PH_LOAD && !(window.PH_LOAD.out > 0)) { clock.getDelta(); requestAnimationFrame(frame); return; }
    // the still stays under the live canvas (hidden by it) until the first scroll or 20 s — removing it right away would
    // make browsers forget it was the page's main paint
    if (!liveSet && window.PH_LOAD && window.PH_LOAD.out > 0) { liveSet = true; liveAt = clock.elapsedTime; }
    if (posterEl && warmed && (cur > 0.002 || clock.elapsedTime > 20)) { posterEl.style.display = "none"; posterEl = null; }
    if (SOFT && warmed) {                                               // without a GPU: ~15 fps, and only while something moves
      if (Math.abs(target - cur) > 1e-4 || intro.t < 1 || moveAmt > 0.01 || cover.r > -1) softBusy = 12;
      if (softBusy <= 0 || (softSkip++ % 4)) { requestAnimationFrame(frame); return; }
      softBusy--;
    }
    warmed = true;
    const rawDt = clock.getDelta(), dt = Math.min(rawDt, SOFT ? 1 / 10 : 1 / 30), time = clock.elapsedTime;
    if (PROF) profLast = performance.now();
    gpuT?.begin();
    if (rawDt < 0.25) {                       // ignore tab switches
      frameAvg += (rawDt - frameAvg) * 0.05;
      // resolution only steps down when frames are genuinely late. Safari runs at a steady 30 fps in Low Power Mode and on
      // some displays — that is a cap, not slowness, and stepping down there only blurred the type
      // the first seconds after the page appears (shader warm-up, first uploads) don't count, and a step down is undone
      // once frames have been comfortably fast for a while
      const settled = clock.elapsedTime - liveAt > 5;
      const limit = PR > 1.5 ? 1 / 27 : 1 / 20;                       // 2× → 1.5× below ~27 fps; 1.5× → 1× only below 20 fps
      const gms = gpuT ? gpuT.ms : 0;                                 // measured GPU ms (0 = not known yet / unsupported)
      // with a GPU timer: step down when the GPU itself needs > 13 ms a frame (no headroom for 60 fps), back up below 6 ms
      slowT = settled && (gms ? gms > 13 : frameAvg > limit) ? slowT + rawDt : 0;
      fastT = settled && (gms ? gms < 6 && frameAvg < 1 / 50 : frameAvg < 1 / 50) ? fastT + rawDt : 0;
      if (!PR_PIN && !SOFT && slowT > 3 && PR > 1) { PR = PR > 1.5 ? 1.5 : 1; slowT = fastT = 0; stepsDown++; liveAt = clock.elapsedTime; gpuT?.reset(); relayout(); }
      // back up when fast again — but no see-sawing: after a second step down it stays where it is
      else if (!PR_PIN && !SOFT && fastT > 6 && PR < PR_MAX && stepsDown < 2) { PR = PR < 1.5 ? 1.5 : PR_MAX; slowT = fastT = 0; liveAt = clock.elapsedTime; gpuT?.reset(); relayout(); }
    }
    cur = REDUCED ? target : cur + (target - cur) * (1 - Math.exp(-rawDt * 8));      // extra damping on top of Lenis
    smx += (mx - smx) * 0.05; smy += (my - smy) * 0.05;
    vel *= 0.9;
    // scroll speed is noisy on tiny scrolls: low-pass it and ignore small values so objects stay still until you really scroll
    velS += (vel - velS) * (1 - Math.exp(-rawDt * 2.5));
    const vEff = Math.sign(velS) * Math.max(0, Math.abs(velS) - 0.25);
  
    // where are we: scene k → k+1, f = 0..1 with a still plateau at both ends
    const M = mapProgress(cur), k = M.k, f = M.f;
    if (warmed && !atScene) settle(k, f);
    navPos = k + f;
    listHold = f < 0.5 ? M.ha : M.hb;
    tlZoom = SCENES[k].kind === "unknowns" && f < 0.5 ? ss(0.01, 0.06, f) : 0;
    { const goal = DOSE.food + DOSE.air + doseWaterLive;              // eases in, then lands exactly (no endless creeping digits)
      doseShown += (goal - doseShown) * (1 - Math.exp(-rawDt * 3.5));
      if (Math.abs(goal - doseShown) < 40) doseShown = goal; }
    { const sh = f < 0.5 ? k : k + 1, kind = SCENES[sh].kind;
      finaleProg = kind === "finale" ? ss(0.05, 0.85, listHold) : sh > FINALE ? 1 : 0;
      humanMorph = k === FINALE ? ss(0.04, 0.72, f) : k > FINALE ? 1 : 0; }
    const shown = f < 0.5 ? k : k + 1, sc = SCENES[shown];
    setUI(f < 0.42 ? k : k + 1);
  
    // water
    const transitioning = f > 0 && f < 1;
    if (transitioning && (ambient -= dt) < 0) { ambient = 0.6; splat(R(), R(), (R() - 0.5) * 90, (R() - 0.5) * 90, 0.004); }
    if (Math.abs(vEff) > 0.05) splat(R(), R(), 0, -vEff * 150, 0.003 + R() * 0.004);
    if (transitioning) fluidAwake = 2.5;
    if (fluidAwake > 0 && !SOFT && !REDUCED) { fluidAwake -= rawDt; stepFluid(dt); }          // the water only moves when something stirs it
    // [readability] the velocity field is frozen while the water sleeps; its last ripple used to stay printed on the type and
    // the figures. The warp eases to a faint residue after the water settles and comes back with the next stir or transition
    warpAmt += (((fluidAwake > 0 || transitioning) ? 1 : 0.15) - warpAmt) * (1 - Math.exp(-rawDt * (fluidAwake > 0 ? 6 : 1.6)));
    compMat.uniforms.uWarp.value = warpAmt;
    // hover field
    if (hoverAwake > 0) {                                                 // cursor field evaporates, then sleeps
      hoverAwake -= rawDt;
      scaleMat.uniforms.uTexture.value = hover.read.texture; scaleMat.uniforms.value.value = hoverAwake > 0 ? Math.exp(-rawDt * ADMIN.cursorFade) : 0;
      pass(scaleMat, hover.write); hover.swap();
    }
    moveAmt *= Math.exp(-dt * 4);
    if (lastPt) {                                                         // smoothed a little, so a jittery mouse still draws an even stroke
      if (!curPt) curPt = { ...lastPt };
      const e = 1 - Math.exp(-rawDt * 28), ox = curPt.x, oy = curPt.y;
      curPt.x += (lastPt.x - curPt.x) * e; curPt.y += (lastPt.y - curPt.y) * e;
      const ve = 1 - Math.exp(-rawDt * 12), idt = 1 / Math.max(rawDt, 1e-3);
      cvx += ((curPt.x - ox) * W / H * idt - cvx) * ve; cvy += ((curPt.y - oy) * idt - cvy) * ve;
    }
    if (pointerIn && curPt && prevPt && moveAmt > 0.002) {
      const pdx = (curPt.x - prevPt.x) * W / H, pdy = curPt.y - prevPt.y;
      const cl = (v) => Math.max(-0.6, Math.min(0.6, v * 9));
      hoverAwake = 12 / ADMIN.cursorFade;
      // stamped along the whole path since the last frame: a fast flick leaves one continuous stroke, not a row of dots
      const n = Math.min(10, Math.max(1, Math.ceil(Math.hypot(pdx, pdy) / 0.01))), k = 1 / Math.sqrt(n);
      const amt = (0.06 + moveAmt * 0.6) * ADMIN.cursorStrength * Math.min(rawDt * 60, 3) * k;
      for (let i = 1; i <= n; i++) splatInto(hover, prevPt.x + (curPt.x - prevPt.x) * i / n, prevPt.y + (curPt.y - prevPt.y) * i / n, amt, cl(pdx) * k, ADMIN.cursorRadius, cl(pdy) * k);
    }
    if (curPt) prevPt = { ...curPt };                                     // every frame: after a pause the stroke starts where the cursor is
  
    mark("fluid+hover");
    // phases of the transition
    // leaving: big figures go first (0–0.2), then the object melts into the ground (0.15–0.5)
    const carry = !!SCENES[k + 1].carry, cp = carry ? ss(0.05, 0.95, f) : 0;   // same object on both sides: it moves instead of melting
    const melt = carry ? 0 : f < 0.5 ? ss(0.15, 0.5, f) : 0;
    drumExit = SCENES[k].kind === "drum" && f < 0.5 ? ss(0, 0.5, f) : 0;   // leaving the drum: dive into it                                 // old object swells into the ground
    // arriving: the object flows out first (0.5–0.8), the big figures condense after it (0.78–0.98)
    // arriving slow and late: the dense core shows first and the ink spreads from it, instead of the whole scattered cloud
    // crossing the threshold at once
    const objA = (f < 0.5 || carry ? 1 : Math.pow(ss(0.5, 0.9, f), 1.6)) * intro.t * (SCENES[shown].shape == null ? 0 : 1);
    // arriving in a scene without an object there is nothing to wait for: its type condenses right after the ground has turned
    // arriving, one layer after another: the object, then the big figures, then the small copy (never all at once)
    const bare = SCENES[k + 1].shape == null, inB = bare ? [0.5, 0.72] : [0.58, 0.8], inT = bare ? [0.66, 0.97] : [0.74, 1];
    let bigMeltT = Math.max(k === FINALE ? 0 : f < 0.5 ? ss(0, 0.2, f) : 1 - ss(inB[0], inB[1], f), 1 - ss(0.25, 0.8, intro.t));   // "Human" carries over into the outro unmelted
    let typeMeltT = Math.max(f < 0.5 ? (drumExit > 0 ? ss(0.04, 0.2, f) : ss(0, 0.35, f)) : 1 - ss(inT[0], inT[1], f), 1 - ss(0.6, 1, intro.t));   // the drum's rings stay sharp while we dive in
    // the scroll only sets where the type is heading; it gets there on its own clock — arriving slowly (~0.6 s), leaving
    // quickly — so the page never pops in under a fast flick. The type canvas changes scene only once the old copy is gone.
    if (typeShown < 0 || REDUCED) { typeShown = shown; meltBd = bigMeltT; meltTd = typeMeltT; }
    if (shown !== typeShown) {
      if (k === FINALE || SCENES[typeShown].kind === "outro") typeShown = shown;   // "Human" is one word across these two: no fade
      else { bigMeltT = typeMeltT = 1; if (meltBd > 0.97 && meltTd > 0.97) typeShown = shown; }
    }
    const ease = (d, t) => d + (t - d) * (1 - Math.exp(-rawDt * (t < d ? 1 / 0.55 : 1 / 0.16)));
    meltBd = REDUCED ? bigMeltT : ease(meltBd, bigMeltT); meltTd = REDUCED ? typeMeltT : ease(meltTd, typeMeltT);
    const bigMelt = meltBd, typeMelt = meltTd, tsc = SCENES[typeShown];
    const mT = ss(0.4, 0.9, f);
    let from = SCENES[k].shape, to = SCENES[k + 1].shape;      // typographic scenes have no object
    if (from == null) from = to ?? 0;
    if (to == null) to = from;
  
    // particles: shapes are uploaded once per pair; the morph itself runs on the GPU
    const objOn = objA > 0.001;
    // the scatter between two shapes peaked just as the new object faded in, so it arrived as a half-screen blot that then
    // shrank. Now it never scatters further than it is at the swap, and gathers in from there while it fades in
    const disp = carry ? 0 : f < 0.5 ? Math.sin(Math.PI * mT) : DISP_SWAP * (1 - ss(0.5, 0.86, f));
    const spread = disp;
    if (from !== curFrom) { curFrom = from; aFrom.set(shapes[from]); mFrom.set(marks[from]); geo.attributes.position.needsUpdate = true; geo.attributes.aMarkA.needsUpdate = true; }
    if (to !== curTo) { curTo = to; aTo.set(shapes[to]); mTo.set(marks[to]); geo.attributes.aTo.needsUpdate = true; geo.attributes.aMarkB.needsUpdate = true; }
    const drift = (to === 0 && from === 0) || (shown === 0 || shown === S - 1) ? 1 - disp : 0;
    const shapeNow = mT < 0.5 ? from : to;
    const drumAmt = SCENES[shown].kind === "drum" && shapeNow === SCENES[shown].shape ? listHold + drumExit * 2.5 : 0;
    const du = denMat.uniforms;
    du.uMT.value = mT; du.uTime.value = REDUCED ? 0 : time; du.uDrift.value = REDUCED ? 0 : drift; du.uDrum.value = drumAmt;
  
    // CPU mirror of the vertex shader, run only while tearing is alive or the list needs the shard's outline
    const tearOn = !REDUCED && objOn && pointerIn && moveAmt > 0.03 && objA > 0.6;
    const trackRows = SCENES[shown].kind === "list" && objA > 0.2;
    rowMin.fill(1e9); rowMax.fill(-1e9);
    if (tearOn || tearAlive || trackRows) {
      const A = shapes[from], B = shapes[to], tear = tearAttr.array;
      const me = points.matrixWorld.elements, cR = Math.cos(points.rotation.y), sR = Math.sin(points.rotation.y);
      const asp0 = W / H, cxA = curPt ? (curPt.x * 2 - 1) * asp0 : 0, cyA = curPt ? curPt.y * 2 - 1 : 0, TR = 0.17;
      const cv = Math.hypot(cvx, cvy) + 1e-4, dirX = cvx / cv, dirY = cvy / cv;   // the stroke's direction: torn bits are carried along it
      const tearPow = moveAmt * 1.4, damp = Math.exp(-dt * 1.3), sp = 0.45 * dt;
      const step = tearOn || tearAlive ? 1 : 2;          // the outline alone is fine from every other particle
      let energy = 0;
      for (let i = 0, j = 0; i < N; i += step, j += 3 * step) {
        const r = rnd[i];
        let x = A[j] + (B[j] - A[j]) * mT + off[j] * disp;
        let y = A[j + 1] + (B[j + 1] - A[j + 1]) * mT + off[j + 1] * disp;
        const z = A[j + 2] + (B[j + 2] - A[j + 2]) * mT + off[j + 2] * disp;
        if (drumAmt > 0) {
          const rl = Math.hypot(x, y), a2 = Math.atan2(y, x) + drumAmt * (1.2 + rl * 2.4), rf = rl * (1 + drumAmt * 0.7 * r * r);
          x = Math.cos(a2) * rf; y = Math.sin(a2) * rf;
        }
        if (trackRows || tearOn) {
          const wx = me[0] * x + me[4] * y + me[8] * z + me[12], wy = me[1] * x + me[5] * y + me[9] * z + me[13], wz = me[2] * x + me[6] * y + me[10] * z + me[14];
          const iz = 1 / (camera.position.z - wz) / TAN;
          if (trackRows) {
            const px = (wx * iz / asp0 * 0.5 + 0.5) * W, py = (0.5 - wy * iz * 0.5) * H, b = Math.floor(py / H * ROWS);
            if (b >= 0 && b < ROWS) { if (px < rowMin[b]) rowMin[b] = px; if (px > rowMax[b]) rowMax[b] = px; }
          }
          if (tearOn) {   // where the cursor drags across the object, small patches break off and drift away very slowly
            const dx = wx * iz - cxA, dy = wy * iz - cyA, d2 = dx * dx + dy * dy;
            if (d2 < TR * TR) {
              const patch = Math.sin(x * 13.1 + Math.sin(y * 9.7) * 2) * Math.sin(z * 11.3 + y * 7.1);
              if (patch > 0) {                                    // patches still break off as chunks, but softly gated: no dead spots
                const d = Math.sqrt(d2) + 1e-4, f = 1 - d / TR, kk = f * f * tearPow * Math.min(patch * 4, 1) / lastSk;
                const px = (dx / d) * 0.35 + dirX * 0.9, py = (dy / d) * 0.35 + dirY * 0.9;
                tv[j] += px * cR * kk; tv[j + 1] += py * kk; tv[j + 2] += (px * sR + (patch - 0.5) * 0.4) * kk;
              }
            }
          }
        }
        if (step === 1) {                                 // spring the torn bits slowly home
          tv[j] = tv[j] * damp - tear[j] * sp; tear[j] += tv[j] * dt;
          tv[j + 1] = tv[j + 1] * damp - tear[j + 1] * sp; tear[j + 1] += tv[j + 1] * dt;
          tv[j + 2] = tv[j + 2] * damp - tear[j + 2] * sp; tear[j + 2] += tv[j + 2] * dt;
          energy += Math.abs(tear[j]) + Math.abs(tear[j + 1]) + Math.abs(tear[j + 2]);
        }
      }
      if (step === 1) {
        tearAttr.needsUpdate = true;
        tearAlive = tearOn || energy > N * 1e-5;
        if (!tearAlive) { tear.fill(0); tv.fill(0); }      // fully healed: stop simulating
      }
    }
  
    mark("cpuParticles");
    let zo = zones(shown)[0];
    if (carry) { const a = zones(k)[0], b = zones(k + 1)[0], e = cp * cp * (3 - 2 * cp); zo = { x: lerp(a.x, b.x, e), y: lerp(a.y, b.y, e), w: lerp(a.w, b.w, e), h: lerp(a.h, b.h, e) }; }
    const Vh = 2 * camera.position.z * TAN, Vw = Vh * camera.aspect;
    const sw2 = lerp(SHAPE_W[from], SHAPE_W[to], mT), sh2 = lerp(SHAPE_H[from], SHAPE_H[to], mT);
    const sk = Math.min(zo.h / H * Vh / sh2, zo.w / W * Vw / sw2) * (drumExit > 0 ? 1 + drumExit * drumExit * 9 : 1 + melt * 0.7);
    points.scale.setScalar(sk); lastSk = sk;
    // diving into the drum the particles grow ~10×: draw proportionally fewer of them (the blur hides it) so overdraw stays flat
    geo.setDrawRange(0, drumExit > 0 ? Math.ceil(N / (1 + drumExit * drumExit * 9)) : N);
    const holdDrift = !REDUCED && sc.shape != null && !FLAT[sc.shape] && (!sc.kind || sc.kind === "drum" || sc.kind === "compare") ? (listHold - 0.5) * 0.015 * Vh : 0;   // slower than the type (diagrams stay put under their labels)
    points.position.set(((zo.x + zo.w / 2) / W - 0.5) * Vw, (0.5 - (zo.y + zo.h / 2) / H) * Vh - vEff * 0.06 + holdDrift, 0);
    // the human turns to face the headline (left); other objects sway around their front
    // turns as it glides when carried; otherwise it simply faces the way of the scene that is showing (no jump when the hold starts)
    const faceL = shapeNow !== 0 ? 0 : carry ? lerp(SCENES[k].face ?? 1, SCENES[k + 1].face ?? 1, cp * cp * (3 - 2 * cp)) : SCENES[shown].face ?? 1;
    // every object but the head turns slowly on its own, and all but stops when the cursor comes near it (felt, not clicked)
    if (!REDUCED) {
      let near = 0;
      if (pointerIn && curPt && zo) {
        const dx = (curPt.x * W - (zo.x + zo.w / 2)) / (zo.w * 0.5), dy = ((1 - curPt.y) * H - (zo.y + zo.h / 2)) / (zo.h * 0.5);
        near = 1 - ss(0.7, 1.5, Math.hypot(dx, dy));
      }
      spinV += (lerp(SPIN_V, SPIN_V * 0.06, near) - spinV) * (1 - Math.exp(-dt * (near > 0.5 ? 4 : 1.5)));   // brakes quicker than it picks up
      spinA += spinV * dt;
    }
    // the head keeps facing its way and the brain stays in profile (its 2016 | 2024 split reads only side-on); the rest turn
    const brainW = lerp(FLAT[from] ? 1 : 0, FLAT[to] ? 1 : 0, mT);   // 1 = a flat diagram: no turn, no sway, no parallax
    const spinW = 0;
    const headRot = (lerp(-0.75, -(Math.PI - 0.75), (1 - faceL) / 2) + (REDUCED ? 0 : Math.sin(time * 0.2) * 0.15)) * (1 - brainW);
    if (spinW === 0) spinA = headRot;                                    // the next object starts turning from where the head faced
    const spinN = headRot + ((((spinA - headRot) % TAU) + TAU * 1.5) % TAU - Math.PI);   // the nearest turn: no whirl back to the head
    points.rotation.y = lerp(headRot, spinN, spinW) + (REDUCED ? 0 : smx * 0.35 * (1 - brainW)) + mT * Math.PI * 0.6 * disp;
    points.rotation.x = smy * 0.1 * (1 - brainW);
    denMat.uniforms.uPlastic.value = lerp(SCENES[k].plastic ?? 0.2, SCENES[k + 1].plastic ?? 0.2, mT);
    denMat.uniforms.uSpread.value = spread;
    const crisp = SCENES[shown].shape != null && FORMS[SCENES[shown].shape].crisp ? 1 : 0;   // line diagrams need fine detail, not a soft mass
    denMat.uniforms.uGain.value = lerp(SHAPE_GAIN[from], SHAPE_GAIN[to], mT) * (1 + melt * 2.5) * (crisp ? NK : 1);
    denMat.uniforms.uDK.value = crisp ? NK : 1;
    denMat.uniforms.uScale.value = 50 * H * PR / 900 * sk * (crisp ? 0.6 : SQK) * lerp(FORMS[from].size, FORMS[to].size, mT);   // half-res target; diagrams ×0.6 (was 0.5): sprites overlap into a line
  
    if (objOn) {
    renderer.setRenderTarget(rtDen); renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(objScene, camera);
    objInkMat.uniforms.uPrev.value = objInk.read.texture;
    objInkMat.uniforms.uDecay.value = lerp(0.75, 0.94, Math.max(disp, Math.min(Math.abs(vEff), 1) * 0.9));
    pass(objInkMat, objInk.write); objInk.swap();
    const rH = (crisp ? 3.2 : 10) + melt * (drumExit > 0 ? 25 : 70) + (1 - objA) * 45 + disp * 16, rV = rH + Math.min(Math.abs(vEff), 2) * 30;
    blur2(objInk.read.texture, blurA, blurB, rH, rV);
    }
  
    mark("object");
    // type
    const numVal = tsc.num ? tsc.num.to * (typeShown === k ? 1 : 1 - Math.pow(1 - ss(0.66, 0.95, f), 3)) : 0;   // counts up as it condenses
    if (tsc.kind === "list") {
      const g = listGeom(tsc); listStep = Math.round(g.topQ); listSlide = (g.topQ - g.top) / H;
      const q = 1 - Math.exp(-rawDt * 3);                                 // the silhouette per band, eased: the shard turns, the rows don't twitch
      let sig = 0;
      for (let b = 0; b < ROWS; b++) {
        const t = rowMax[b] >= rowMin[b] ? Math.max(W / 2 - rowMin[b], rowMax[b] - W / 2) : 0;
        sHalf[b] += (t - sHalf[b]) * q; sig += sHalf[b];
      }
      listStep += "|" + Math.round(sig / ROWS / 3);                       // redraw when the silhouette has really changed, not every frame
    } else listSlide = 0;
    const redrawn = drawType(typeShown, numVal, time, vEff);
    updateTimeline(tsc, tsc.kind === "unknowns");
    mark("drawType");
    const bb = (tsc.kind === "list" && COMPACT ? 2.5 : (tsc.bigBlur ?? (tsc.title ? 12 : 16)) * (COMPACT ? 0.5 : 1)),   // the ink bleed keeps its ratio to the type: two-line titles and phone type are set smaller
      blurKey = bb + "|" + bigMelt.toFixed(3) + "|" + bigLiquid.toFixed(1), blurKeyS = typeMelt.toFixed(3) + "|" + ADMIN.blur;
    if ((redrawn & 1) || blurKey !== lastBlurKey) { lastBlurKey = blurKey; const lq = 1.155 * bigLiquid; blur2(bigTex, tbA, tbB, Math.hypot(bb + bigMelt * 40, lq), Math.hypot(bb + bigMelt * 55, lq)); }
    if ((redrawn & 2) || blurKeyS !== lastBlurKeyS) {
      lastBlurKeyS = blurKeyS;
      const melting = typeMelt > 0.02, [sa, sb] = melting ? [tsHA, tsHB] : [tsA, tsB];
      blur2(smallTex, sa, sb, ADMIN.blur + typeMelt * 30, ADMIN.blur + typeMelt * 40);
      compMat.uniforms.uTSb.value = sb.texture;
    }
  
    mark("typeBlur+upload");
    // composite
    const zk = zones(k)[0];
    const cu = compMat.uniforms, asp = W / H;
    cu.uVel.value = velocity.read.texture; cu.uHover.value = hover.read.texture;
    cu.uObj.value = objInk.read.texture; cu.uTB.value = bigTex; cu.uTS.value = smallTex;
    cu.uGA.value = blueGround(k) ? 1 : 0; cu.uGB.value = blueGround(k + 1) ? 1 : 0;
    if (SCENES[k].kind === "unknowns") cu.uOrigin.value.set(tlEnd.x / W, 1 - tlEnd.y / H);   // the next scene pours out of the timeline's open end
    else cu.uOrigin.value.set(Math.min(Math.max((zk.x + zk.w / 2) / W, 0.05), 0.95), Math.min(Math.max(1 - (zk.y + zk.h / 2) / H, 0.05), 0.95));
    // the flood only needs to reach the farthest corner (plus the liquid edge's reach), and it eases the covered AREA, not the
    // radius: before, most of the screen changed colour in a few frames at the end of the spread and read as a flash
    const o = cu.uOrigin.value, rEnd = Math.max(Math.hypot(o.x * asp, o.y), Math.hypot((1 - o.x) * asp, o.y), Math.hypot(o.x * asp, 1 - o.y), Math.hypot((1 - o.x) * asp, 1 - o.y)) + 0.24;
    cu.uR.value = SCENES[k].kind === "unknowns"
      ? f <= 0 ? -1 : lerp(5.5 * U * tlEnd.k / H, rEnd, Math.sqrt(ss(0, 0.66, f)))   // starts as the end drop itself, then floods out
      : f <= 0 ? -1 : lerp(-0.02, rEnd, Math.sqrt(ss(0.06, 0.7, f)));
    cu.uFar.value = rEnd;
    { // the drum ring turns with the scroll (and a slow drift), and grows ×10 as we dive in
      const on = tsc.kind === "drum" && ringTex ? 1 : 0;
      if (on) {
        const r = drumRing(tsc), rot = -Math.PI * 0.95 - listHold * Math.PI * 1.1 - drumExit * Math.PI * 3 + time * 0.03, dA = rot - RING_ROT0;
        cu.uRing.value.set(r.cx * PR, (H - r.cy) * PR, 1 + drumExit * drumExit * 9, (1 - ss(0.3, 0.46, f < 0.5 ? f : 0)) * (1 - typeMelt * (drumExit > 0 ? 0 : 1))); cu.uRingCS.value.set(Math.cos(-dA), Math.sin(-dA));
      } else cu.uRing.value.w = 0;
    }
    cu.uAspect.value = asp; cu.uTime.value = time;
    cu.uCov.value = cover.r; cu.uHole.value = cover.h; cover.k = cover.r > -1 && cover.h < 0 ? ss(-0.3, 0.6, cover.r) : 0;
    cu.uSoft.value = crisp ? 0.45 : 0.8; cu.uThresh.value = crisp ? 0.12 : 0.16;   // diagrams: a little more of the smoothed mask, a little higher threshold → clean strokes, no hair
    cu.uSBase.value = ADMIN.inkSoftness; cu.uSTh.value = ADMIN.inkThreshold; cu.uSGrain.value = ADMIN.edgeRoughness;
    { // divider for the 2016 ↔ 2024 brain: follows the cursor over the brain, otherwise glides with the scroll
      const isCmp = tsc.kind === "compare", o = zones(typeShown)[0];
      const overBrain = pointerIn && lastPt && lastPt.x * W > o.x && lastPt.x * W < o.x + o.w;
      if (!isCmp) cmpHold = null;
      // with the scroll the divider sweeps right to left: the analysed side grows over the raw footage
      const tx = cmpHold != null ? Math.min(Math.max(cmpHold, o.x), o.x + o.w) : overBrain && !cmpTouch ? lastPt.x * W : lerp(o.x + o.w * 0.9, o.x + o.w * 0.1, listHold);
      compareX += (tx - compareX) * (1 - Math.exp(-rawDt * 6));
      if (!isCmp) compareX = o.x + o.w * 0.9;
      cu.uCompare.value = isCmp ? 1 : 0; cu.uDivX.value = compareX / W;
    }
    cu.uScuff.value = ADMIN.scuff; cu.uScuffSmall.value = ADMIN.scuffSmall; cu.uScuffScale.value = ADMIN.scuffPatches; cu.uSpeck.value = ADMIN.scuffGrain;
    { // when the sources overflow the screen (phones), they scroll through the last scene's own stretch of the page
      const over = tsc.kind === "outro" ? Math.max(0, outro.scrollHeight - outro.clientHeight) : 0;
      const st = Math.round(over * ss(0.04, 0.96, listHold));
      if (over && Math.abs(outro.scrollTop - st) > 0.5) outro.scrollTop = st;
    }
    { // DOM parts of the last scenes: the dose switch and the outro follow the scene's visibility
      const vis = 1 - typeMelt;
      doseVis = tsc.kind === "dose" ? vis : 0;
      setStyle(doseBtns, "pointerEvents", doseVis > 0.5 ? "auto" : "none"); setStyle(doseBtns, "visibility", doseVis > 0.05 ? "visible" : "hidden");
      if (doseVis > 0) for (const [b, r] of [[btnBottled, doseUI.a], [btnTap, doseUI.b]]) { setStyle(b, "left", r.x + "px"); setStyle(b, "top", r.y + "px"); setStyle(b, "width", r.w + "px"); setStyle(b, "height", r.h + "px"); }
      const ov = tsc.kind === "outro" ? vis : 0;
      const ovC = ov * (1 - cover.k);                                  // the flood washes the DOM outro away too
      setStyle(outro, "opacity", ovC.toFixed(2)); setStyle(outro, "visibility", ov > 0.01 ? "visible" : "hidden");
      setStyle(outro, "pointerEvents", ov > 0.5 ? "auto" : "none");
    }
    updateDrops(time, rawDt);
    if (analyzeBtn) { setStyle(analyzeBtn, "left", analyzeUI.x + "px"); setStyle(analyzeBtn, "top", analyzeUI.y + "px"); setStyle(analyzeBtn, "width", analyzeUI.w + "px"); setStyle(analyzeBtn, "height", analyzeUI.h + "px"); }
    setStyle(soundBtn, "left", soundUI.x + "px"); setStyle(soundBtn, "top", soundUI.y + "px"); setStyle(soundBtn, "width", soundUI.w + "px"); setStyle(soundBtn, "height", soundUI.h + "px");
    sound.update(Math.abs(vEff), f > 0 && f < 1, 1 - typeMelt);
    { // D: in a pause the big figure drifts up with the scroll, faster than the object (depth); E: a fast scroll leaves
      // the big type a little behind and the small copy less so — weight, not a flat sheet
      const drift = !REDUCED && (!tsc.kind || tsc.kind === "drum" || tsc.kind === "compare") ? (listHold - 0.5) * 0.035 : 0;
      cu.uOffB.value = drift + listSlide - (REDUCED ? 0 : vEff * 0.014); cu.uOffS.value = REDUCED ? 0 : -vEff * 0.005;
    }
    cu.uObjXor.value = carry && f > 0 ? 1 : 0;
    cu.uObjA.value = objA; cu.uObjBlue.value = blueGround(shown) ? 0 : 1; cu.uMeltT.value = typeMelt; cu.uMeltB.value = bigMelt; cu.uMelt.value = melt;
    mark("uniforms+dom");
    pass(compMat, null);
    gpuT?.end();
    if (PROF) { gl0.finish(); mark("composite+gpuFlush"); }
    requestAnimationFrame(frame);
  }
  // without a GPU the 3D (and its slow, CPU-side shader compile) starts on the first sign of a person — a move, scroll, touch
  // or key; until then the still of the first screen is the page
  if (SOFT && !atScene) {
    canvas.style.visibility = "hidden";                                 // an untouched WebGL canvas would cover the still with black
    const boot = () => {
      for (const ev of BOOT_EVENTS) removeEventListener(ev, boot);
      intro.t = 0; gsap.to(intro, { t: 1, duration: 1.8, ease: "power2.out" });   // the first screen condenses in as usual
      frame(); requestAnimationFrame(() => { canvas.style.visibility = ""; });
    };
    const BOOT_EVENTS = ["pointermove", "pointerdown", "wheel", "touchstart", "keydown", "scroll"];
    for (const ev of BOOT_EVENTS) addEventListener(ev, boot, { passive: true, signal });
  } else frame();
}
