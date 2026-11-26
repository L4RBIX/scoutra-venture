/*
 * Plastic Human — preloader (the liquid ink ring), ported from the source page's first inline script.
 * It publishes window.PH_LOAD, which the story engine waits on before the first screen condenses in.
 */
/* eslint-disable */
export function startPreloader(signal) {
  // preloader: a liquid ring of ink that turns, a heavier lobe running round it and shedding drops that drift off and shrink.
  // When the site is ready the ring opens outwards — the inside of the ring is the site, the outside the white sheet — and
  // sweeps off the screen. One small shader, nothing redrawn or uploaded, so it stays smooth while the site loads behind it.
    const pre = document.getElementById("pre"), c = document.getElementById("pre-c");
    const L = window.PH_LOAD = { done: false, out: 0, resolve: null, add() {} };
    L.finish = () => new Promise((r) => { L.done = true; L.resolve = r; });
    if (/[?&]at=/.test(location.search)) { pre.style.display = "none"; L.out = 1; L.finish = () => Promise.resolve(); return; }
    requestAnimationFrame(() => setTimeout(() => { if (!signal.aborted) start(); }));                        // first let the page paint, then set up WebGL
    function start() {
    const opts = { alpha: true, premultipliedAlpha: true, antialias: false };
    const gl = c.getContext("webgl2", opts) || c.getContext("webgl", opts), GL2 = typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
    if (!gl) {                                                              // no WebGL at all: the still under it stays the page
      const fade = () => { L.out = 1; pre.style.transition = "opacity .6s"; pre.style.opacity = 0; setTimeout(() => pre.style.display = "none", 700); };
      if (L.done) { fade(); L.resolve && L.resolve(); }
      L.finish = () => { fade(); return Promise.resolve(); }; return;
    }
    // no GPU (WebGL emulated on the CPU, e.g. some VMs and page-speed robots): far fewer pixels and frames
    const SOFT = window.PH_SOFT = (() => { try { const d = gl.getExtension("WEBGL_debug_renderer_info"); return /swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch (e) { return false; } })();
    // without a GPU the ring would only stutter: skip it — the still of the first screen shows at once, the live page takes over
    if (SOFT || matchMedia("(prefers-reduced-motion: reduce)").matches) { gl.getExtension("WEBGL_lose_context")?.loseContext(); pre.style.display = "none"; L.out = 1; L.resolve && L.resolve(); L.finish = () => Promise.resolve(); return; }
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const prog = gl.createProgram();
    const HEAD = GL2 ? "#version 300 es\n" : "", ATT = GL2 ? "in" : "attribute", VOUT = GL2 ? "out" : "varying", VIN = GL2 ? "in" : "varying";
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, `${HEAD}${ATT} vec2 p; ${VOUT} vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `${HEAD}precision highp float;
      ${GL2 ? "out vec4 o;" : "#define o gl_FragColor"}
      uniform vec2 uRes; uniform float uTime, uIn, uOut; ${VIN} vec2 v;
      float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
      float h(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f);
        return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + 1.), f.x), f.y); }
      const float SPIN = 1.7, TAU = 6.28318;
      void main(){
        float S = min(uRes.x, uRes.y) * .5;
        vec2 q = (v * uRes - uRes * .5) / S;                               // centred, the short side spans -1..1
        float t = uTime, lead = t * SPIN;                                    // where the heavy lobe is
        float R = (.16 + uOut * uOut * 2.4) * uIn;                           // opens outward at the end
        float len = length(q), ang = atan(q.y, q.x);
        float rel = mod(ang - lead + 3.14159, TAU) - 3.14159;                // angle from the lobe
        float lobe = exp(-rel * rel * 2.2);
        vec2 dir = q / max(len, 1e-4);
        float wob = (vn(dir * 1.6 + vec2(t * .45, -t * .3)) - .5) * .014;  // the ink never sits still (noise on the direction: no seam)
        float th = (.011 + .024 * lobe + wob * .5) * uIn * (1. + uOut * 3.);
        float dr = len - R - wob;
        float field = th * th / (dr * dr + 1e-6);                            // a metaball ring: drops melt into it
        // drops: each leaves from the lobe, drifts out and a little behind it, shrinks and is gone; then a new one is born
        for (int i = 0; i < 12; i++) {
          float fi = float(i), sp = .28 + h1(fi) * .22, life = fract(t * sp + h1(fi + 4.));
          float born = t - life / sp, cyc = floor(t * sp + h1(fi + 4.));
          float wa = born * SPIN - (.15 + h1(fi + cyc * 3.1) * .5);         // a little behind where the lobe was
          float dist = R + life * (.16 + h1(fi + cyc * 7.3) * .22) * (1. + uOut * 2.);
          vec2 dp = vec2(cos(wa - life * .35), sin(wa - life * .35)) * dist;
          float r = (.012 + h1(fi + cyc * 1.7) * .02) * pow(1. - life, .8) * smoothstep(0., .08, life + .02) * uIn;
          vec2 d = q - dp; field += r * r / (dot(d, d) + 1e-6);
        }
        field = min(field, 3.);
        float ew = ${GL2 ? "max(fwidth(field) * .7, 1e-3)" : ".03"};
        float ink = smoothstep(1. - ew, 1. + ew, field);
        // inside the ring is the site, outside the white sheet — but only once it starts to open
        float inside = 1. - smoothstep(-.004, .004, len - (R - th * .5));
        float sheet = 1. - inside * smoothstep(0., .05, uOut);
        o = vec4(mix(vec3(sheet), vec3(.0137, .0452, 1.), ink), max(sheet, ink));   // white sheet, blue ink — exactly the site's blue as it reaches the screen
      }`));
    gl.linkProgram(prog); gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const pl = gl.getAttribLocation(prog, "p"); gl.enableVertexAttribArray(pl); gl.vertexAttribPointer(pl, 2, gl.FLOAT, false, 0, 0);
    const U = (n) => gl.getUniformLocation(prog, n), uRes = U("uRes"), uTime = U("uTime"), uIn = U("uIn"), uOut = U("uOut");
    let last = performance.now(), t0 = last, released = false, inA = 0;
    let skip = 0;
    function tick(now) {
      if (signal.aborted) { gl.getExtension("WEBGL_lose_context")?.loseContext(); return; }
      if (SOFT && (skip++ % 3)) { requestAnimationFrame(tick); return; }                 // ~20 fps without a GPU
      const dt = Math.min((now - last) / 1000, SOFT ? 0.1 : 0.05), t = (now - t0) / 1000; last = now;  // a main-thread hitch counts as one frame, no jump
      const dpr = SOFT ? 0.5 : Math.min(devicePixelRatio, 1.5), W = innerWidth, H = innerHeight;
      if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      inA = Math.min(1, inA + dt / 0.9);                                              // the ring blooms in
      if (L.done && t > 1.8) L.out = Math.min(L.out + dt / 1.5, 1);                   // at least a couple of turns, then open
      if (L.out > 0.2 && !released) { released = true; L.resolve && L.resolve(); }      // the site starts appearing as the ring opens
      const e = 1 - Math.pow(1 - inA, 3);
      gl.viewport(0, 0, c.width, c.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uRes, c.width, c.height); gl.uniform1f(uTime, t); gl.uniform1f(uIn, e); gl.uniform1f(uOut, L.out * L.out * (3 - 2 * L.out));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (L.out > 0) pre.style.background = "transparent";                           // the shader paints the sheet from here on
      if (L.out >= 1) { pre.style.display = "none"; gl.getExtension("WEBGL_lose_context")?.loseContext(); return; }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    }
  
}
