'use strict';

// The film's light path solver (source/kerr.cpp), rewritten for the browser.
// Start at the camera in the first frame. Follow one ray backward around a
// spinning black hole until it reaches the gas, the hole or the stars.
// Units: G = c = M = 1. The z axis is the spin axis. The camera is at +x.
const traceLight = (() => {
  const a = .19, a2 = a * a;                           // spin
  const disk = [5.2, 21];                              // radii of the bright gas
  const radius = 183 - 13.6 * Math.cos(-.84), span = radius * 24.8 / 177;
  const elevation = (2.8 + 1.49 * Math.sin(.24)) * Math.PI / 180;
  const roll = (1.4 + 2.65 * Math.cos(.45)) * Math.PI / 180;
  const shift = [.384, .25 + .116 * Math.sin(.24)];
  const ce = Math.cos(elevation), se = Math.sin(elevation);
  const D = radius * radius - 2 * radius + a2, B = radius * radius + a2;
  const sigma = B * B - a2 * D * ce * ce, rho = Math.sqrt(radius * radius + a2 * se * se);
  const alpha = rho * Math.sqrt(D / sigma), varpi = ce * Math.sqrt(sigma) / rho;
  const omega = 2 * a * radius / sigma;

  // x and y run from 0 to 1 across the 16:9 picture, from the upper left.
  return (x, y) => {
    const sx = (x - .5) * 16 / 9 * span, sy = (.5 - y) * span;
    const X = sx * Math.cos(roll) + sy * Math.sin(roll) + shift[0];
    const Y = -sx * Math.sin(roll) + sy * Math.cos(roll) + shift[1];
    const inv = 1 / Math.hypot(X, Y, radius), E = alpha - omega * varpi * X * inv;
    const l = -varpi * X * inv / E, p = rho * Y * inv / E;
    const q = p * p + se * se * (l * l / (ce * ce) - a2), b2 = l * l + q;
    const k = a2 - b2, d = q + (l - a) ** 2;
    const horizon = 1 / (1 + Math.sqrt(1 - a2) + .0001), start = 1 / radius;

    // A unit direction and 1/r, in a frame that turns with the dragging term.
    const accel = f => {
      const s = -b2 - 2 * a2 * f[2] * f[2];
      return [s * f[0], s * f[1], (s + a2) * f[2], f[3] * (k + f[3] * (3 * d - 2 * a2 * q * f[3]))];
    };
    const drag = s => -a * s * (2 - a * l * s) / (1 - 2 * s + a2 * s * s);
    const rate = f => {
      const r = 1 / f[3];
      return r * r + a2 * f[2] * f[2] + 2 * r * (r * r + a2 - a * l) / (r * r - 2 * r + a2);
    };
    const add = (f, ...terms) => f.map((v, i) => terms.reduce((n, [s, g]) => n + s * g[i], v));
    const place = (f, turn) => {
      const c = Math.cos(turn), s = Math.sin(turn);
      return [(f[0] * c - f[1] * s) / f[3], (f[0] * s + f[1] * c) / f[3], f[2] / f[3]];
    };

    let pos = [ce, 0, se, start], f0 = accel(pos), phi = .006 * Math.sin(.9), time = 0, gap = 0;
    let vel = [-se * p, -l / ce, ce * p, Math.sqrt(1 + start * start * (k + start * (2 * d - a2 * q * start)))];
    const step = .035 / Math.sqrt(Math.max(20, b2)), path = [[...place(pos, phi), 0]];
    for (let i = 0; i < 900; i++) {
      const h = vel[3] > 0 ? Math.min(step, .12 * pos[3]) : step;
      const m1 = add(pos, [.5 * h, vel], [.125 * h * h, f0]), fm = accel(m1);
      const m2 = add(pos, [.5 * h, vel], [.125 * h * h, fm]);
      const end = add(pos, [h, vel], [h * h / 6, f0], [h * h / 3, fm]), f1 = accel(end);
      const middle = m1.map((v, j) => (2 * v + m2[j]) / 3);
      if (end[3] >= horizon) return {path, kind: 'hole', gap};
      if (end[3] <= 1 / 400) return {path, kind: 'stars', gap};
      const turn = h * (drag(pos[3]) + 4 * drag(m2[3]) + drag(end[3])) / 6;
      const elapsed = h * (rate(pos) + 4 * rate(m2) + rate(end)) / 6;
      if (pos[2] * end[2] < 0) {
        const part = pos[2] / (pos[2] - end[2]);
        const hit = add(pos, [part, end.map((v, j) => v - pos[j])]), r = 1 / hit[3];
        if (r > disk[0] && r < disk[1]) {
          const point = place(hit, phi + part * turn);
          path.push([...point, time + part * elapsed]);
          return {path, kind: 'gas', gap, radius: r, far: point[0] < 0, under: pos[2] < 0};
        }
        if (r < disk[0]) gap++;                        // passed between the gas and the hole
      }
      vel = add(vel, [h / 6, f0], [h * 2 / 3, accel(middle)], [h / 6, f1]);
      pos = end; f0 = f1; phi += turn; time += elapsed;
      path.push([...place(pos, phi), time]);
    }
    return {path, kind: 'hole', gap};
  };
})();

// --- engine ---
// A live black hole for the page and for the lab. `bend` goes from 1 (light follows
// gravity) to 0 (light goes straight), so the two arcs fold down into a flat disk.
const Hole = (() => {
  const get = id => document.getElementById(id);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const rad = Math.PI / 180, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
  const mix = (a, b, t) => a + (b - a) * t;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  const folder = new URL('.', document.currentScript.src);

  // The camera of the film's first frame. The model has no spin, so .3 moves it into line.
  const R = 183 - 13.6 * Math.cos(-.84), span = R * 24.8 / 177;
  const film = {az: .006 * Math.sin(.9), el: (2.8 + 1.49 * Math.sin(.24)) * rad, roll: (1.4 + 2.65 * Math.cos(.45)) * rad,
    sx: .384 - .3, sy: .25 + .116 * Math.sin(.24), bend: 1, gain: 1.75, reach: 26};
  const side = {az: -84 * rad, el: 16 * rad, roll: 0, sx: 0, sy: 0, bend: 0, gain: .2, reach: 26};

  const vertex = `#version 300 es
    in vec2 corner; void main() { gl_Position = vec4(corner, 0, 1); }`;
  const head = `#version 300 es
    precision highp float;
    uniform sampler2D gas, sky; uniform vec3 eye, right, up, ahead; uniform vec2 center, shift, turn;
    uniform float scale, bend, gain, clock, rim, warm, reach, hole, stars; out vec4 color;
    const float tau = 6.2831853, pi = 3.14159265, r0 = 4.3, span = ${Math.log(26 / 4.3)};
    const float period = 96.;
    `;
  const disk = `
    vec4 texel(vec2 uv, vec2 dx, vec2 dy) {
      vec4 t = textureGrad(gas, uv, dx, dy);
      return vec4(t.rgb * t.rgb * t.rgb * 24., t.a);
    }
    // Light and opacity of the disk where a ray crosses it.
    vec4 shade(vec2 at, vec2 dx, vec2 dy, float slant) {
      float r = length(at);
      if (r < r0 || r > 26.) return vec4(0);
      vec2 a = vec2(-at.y, at.x) / (r * r * tau), b = at / (r * r * span);
      dx = vec2(dot(a, dx), dot(b, dx)); dy = vec2(dot(a, dy), dot(b, dy));
      float y = log(r / r0) / span, x = atan(at.y, at.x) / tau + .5, rate = period / (tau * (pow(r, 1.5) + .19));
      // Two copies of the gas take turns, so the shear never winds up.
      float f = fract(clock / period + .5), g = fract(f + .5), w = smoothstep(0., 1., 1. - abs(2. * f - 1.));
      vec4 one = texel(vec2(x - (f - .5) * rate, y), dx, dy);
      vec4 two = texel(vec2(x - (g - .5) * rate, y), dx, dy);
      vec4 t = mix(two, one, w);
      float through = min(1. / max(slant, .02), 14.), thin = clamp(t.a, .0005, .995);
      float a2 = 1. - pow(1. - thin, through);
      return vec4(t.rgb / thin * a2, a2) * (reach > 25.9 ? 1. : smoothstep(reach, reach * .6, r));
    }
    `;
  const light = `
    vec3 tone(vec3 v) {                                    // close to Blender's AgX
      v = mat3(.842479, .0423282, .0423757, .0784336, .878469, .0784336, .0792237, .0791661, .879143) * max(v, 0.);
      v = clamp((log2(max(v, 1e-10)) + 12.47393) / 16.5, 0., 1.);
      vec3 a = v * v, b = a * a;
      v = 15.5 * b * a - 40.14 * b * v + 31.96 * b - 6.868 * a * v + .4298 * a + .1191 * v - .00232;
      v = pow(max(v, 0.), vec3(mix(1.06, 1.3, warm)));
      v = mix(vec3(dot(v, vec3(.2126, .7152, .0722))), v, mix(.94, 1.12, warm));
      return clamp(mat3(1.19688, -.0528969, -.0529716, -.0980209, 1.1519, -.0980434, -.0990297, -.0989612, 1.15107) * v, 0., 1.);
    }
    // The film's sky. Each star stays a point, however much gravity stretches the sky around it.
    uint mixed(uint v) { v ^= v >> 16; v *= 0x7feb352du; v ^= v >> 15; v *= 0x846ca68bu; return v ^ (v >> 16); }
    float chance(uint v) { return float(mixed(v) >> 8) / 16777216.; }
    vec3 points(vec3 d, vec3 px, vec3 py) {
      float flat2 = max(1. - d.z * d.z, 1e-4), across = sqrt(flat2);
      vec2 dx = vec2((d.y * px.x - d.x * px.y) / flat2, px.z / across), dy = vec2((d.y * py.x - d.x * py.y) / flat2, py.z / across);
      const float around = 900.; float unit = around / tau;
      vec2 p = vec2(atan(d.y, -d.x), asin(clamp(d.z, -1., 1.))) * unit, a = vec2(dx.x * across, dx.y) * unit, b = vec2(dy.x * across, dy.y) * unit;
      float xx = (a.x * a.x + b.x * b.x) * .42 + 4e-5, xy = (a.x * a.y + b.x * b.y) * .42, yy = (a.y * a.y + b.y * b.y) * .42 + 4e-5;
      float area = xx * yy - xy * xy; vec3 c = vec3(0);
      if (across < .06 || area > .5 || area < 1e-12) return c;
      float power = min(.02 / sqrt(area), 3.) * smoothstep(.5, .08, area) * smoothstep(.06, .15, across);
      vec2 cell = floor(p - .5);
      for (int i = 0; i < 4; i++) {
        vec2 q = cell + vec2(i & 1, i >> 1);
        uint key = mixed(uint(int(mod(q.x, around))) * 0x949fd35bu + uint(int(q.y) + 4096) * 0x360d2643u);
        vec2 o = (q + vec2(chance(key), chance(key + 1u)) - p) * vec2(across, 1.);
        float fall = (yy * o.x * o.x + xx * o.y * o.y - 2. * xy * o.x * o.y) / area;
        if (fall > 18.) continue;
        if (chance(key + 4u) > across * 2.) continue;        // the cells get narrow near a pole: keep fewer stars there
        float heat = chance(key + 3u);
        c += mix(vec3(1.25, .86, .56), vec3(.72, .86, 1.3), heat) * power * .0034 * pow(.018 + chance(key + 2u), -1.55) * exp(-.5 * fall);
      }
      return c;
    }
    vec3 heaven(vec3 d, vec3 px, vec3 py) {
      float flat2 = max(1. - d.z * d.z, 1e-4), across = sqrt(flat2);
      vec2 dx = vec2((d.y * px.x - d.x * px.y) / flat2, px.z / across), dy = vec2((d.y * py.x - d.x * py.y) / flat2, py.z / across);
      vec2 at = vec2(atan(d.y, -d.x), asin(clamp(d.z, -1., 1.)));
      vec3 c = textureGrad(sky, vec2(at.x / tau + .5, .5 - at.y / pi), dx * vec2(1. / tau, -1. / pi), dy * vec2(1. / tau, -1. / pi)).rgb;
      c = c * c * c * .12 + points(d, px, py);
      // The grid of stars closes at its two poles. Fill them with stars from a turned grid.
      if (across < .15) c += points(d.yzx, px.yzx, py.yzx) * smoothstep(.15, .06, across);
      return c;
    }
    `;
  const fragment = head + disk + light + `
    // Each ray stays in one plane. Follow u = 1 / r as the angle grows.
    int march(vec2 v, out vec3 hits[3], out float most, out vec3 away) {
      float far = length(eye);
      vec3 d = normalize(ahead * far + right * v.x + up * v.y), e1 = eye / far;
      float down = dot(d, e1); vec3 e2 = normalize(d - down * e1); float across = length(d - down * e1);
      float u = 1. / far, w = -down / across * u, angle = 0., h = .055;
      float next = atan(-e1.z, e2.z); if (next <= 0.) next += pi;
      float acc = -u + 3. * bend * u * u; int n = 0;
      hits = vec3[3](vec3(0), vec3(0), vec3(0)); most = 0.; away = vec3(0);
      for (int i = 0; i < 190; i++) {
        float u1 = u + h * w + .5 * h * h * acc, acc1 = -u1 + 3. * bend * u1 * u1, w1 = w + .5 * h * (acc + acc1);
        if (next < angle + h && n < 3) {
          float t = (next - angle) / h, uc = u + t * (u1 - u) + .5 * h * h * acc * t * (t - 1.), wc = mix(w, w1, t);
          if (uc > 0. && uc < hole) {
            vec3 q = cos(next) * e1 + sin(next) * e2;
            float tilt = abs(-sin(next) * e1.z + cos(next) * e2.z) / sqrt(1. + wc * wc / (uc * uc));
            hits[n++] = vec3(q.xy / uc, tilt);
          }
          next += pi;
        }
        most = max(most, u1);
        if (u1 < 0.) {                                     // gone: the part of the sky that it came from
          float end = angle + h * u / (u - u1); away = cos(end) * e1 + sin(end) * e2;
        }
        if (u1 > hole || u1 < 0.) break;
        u = u1; w = w1; acc = acc1; angle += h;
      }
      return n;
    }
    void main() {
      vec2 s = (gl_FragCoord.xy - center) / scale;
      vec2 v = vec2(s.x * turn.x + s.y * turn.y, -s.x * turn.y + s.y * turn.x) + shift;
      vec3 hits[3], away; float most; int n = march(v, hits, most, away);
      vec3 sx = dFdx(away), sy = dFdy(away);
      vec2 ax = dFdx(hits[0].xy), ay = dFdy(hits[0].xy), bx = dFdx(hits[1].xy), by = dFdy(hits[1].xy);
      vec3 sum = vec3(0); float clear = 1.; vec4 c;
      if (n > 0) { c = shade(hits[0].xy, ax, ay, hits[0].z); sum += c.rgb * clear; clear *= 1. - c.a; }
      // The thin ring is the second image of the disk in the upper half, and the third image in the
      // lower half. It is only a few pixels wide, so use more rays near it.
      float from = length(v), first = atan(-eye.z / length(eye), (right.z * v.x + up.z * v.y) / from) / pi;
      if (first <= 0.) first += 1.;
      bool ringed = bend > .6 && from > 5.17 * bend - 2. / scale && from < 5.34 * bend + 2. / scale, upper = first > .75;
      float weight = upper ? 1. : smoothstep(.75, .4, first) * smoothstep(.6, .75, bend);
      if (n > 1 && !(ringed && upper)) { c = shade(hits[1].xy, bx, by, hits[1].z); sum += c.rgb * clear; clear *= 1. - c.a; }
      if (ringed && weight > 0.) {
        vec3 ring = vec3(0), at[3], w; float m;
        for (int i = 0; i < 16; i++) {
          float o = (float(i) + .5) / 8. - 1.;
          int k = upper ? 1 : 2;
          if (march(v + v / from * o * 1.3 / scale, at, m, w) > k)
            ring += shade(at[k].xy, vec2(2, 0), vec2(0, 2), at[k].z).rgb * (1. - abs(o)) / 8.;
        }
        sum += ring * clear * weight;
      }
      if (stars > 0. && most < hole && dot(away, away) > .5) sum += heaven(normalize(away), sx, sy) * clear * stars * mix(vec3(1), vec3(.86, 1.16, 1.72), warm);
      vec3 shown = tone(sum * .349 * gain * mix(vec3(1, .97, 1.05), vec3(1.16, .86, .58), warm));
      float edge = fwidth(most) + 1e-5, black = smoothstep(hole - edge, hole, most);
      // A faint rim keeps the hole visible in front of dark gas.
      float glow = exp(-max(1. / max(most, .01) - 2., 0.) * 2.4) * (1. - black) * rim * clear;
      shown += vec3(.95, .62, .34) * glow * .5;
      float cover = max(1. - clear, black);
      color = vec4(shown, max(cover, max(shown.r, max(shown.g, shown.b))));
    }`;

  // The gas of the film's first frame, seen from above: color in the upper half, opacity in the lower.
  // A soft glow, like the one in the film: mix in two small, smooth copies of the frame.
  const finish = `#version 300 es
    precision highp float;
    uniform sampler2D scene; uniform vec2 size, level, share; out vec4 color;
    vec4 soft(float small) {
      vec2 n = vec2(textureSize(scene, int(small))), q = gl_FragCoord.xy / size * n - .5, f = fract(q), g = 1. - f; q -= f;
      vec2 a = g * g * g / 6., b = (4. - 6. * f * f + 3. * f * f * f) / 6., d = f * f * f / 6., left = a + b, right = 1. - left;
      vec2 x = (q - .5 + b / left) / n, y = (q + 1.5 + d / right) / n;
      return left.y * (left.x * textureLod(scene, x, small) + right.x * textureLod(scene, vec2(y.x, x.y), small))
        + right.y * (left.x * textureLod(scene, vec2(x.x, y.y), small) + right.x * textureLod(scene, y, small));
    }
    void main() {
      vec4 glow = soft(level.x) * share.x + soft(level.y) * share.y;
      color = glow + texelFetch(scene, ivec2(gl_FragCoord.xy), 0) * (1. - glow.a);
    }`;
  const gas = {};
  const loadGas = name => gas[name] ??= (async () => {
    const image = new Image(); image.src = new URL('media/' + name, folder); await image.decode();
    const w = image.width, h = image.height / 2, flat = document.createElement('canvas');
    flat.width = w; flat.height = h;                       // one half at a time: iPhones refuse very large canvases
    const c = flat.getContext('2d', {willReadFrequently: true}), read = y => { c.drawImage(image, 0, y); return c.getImageData(0, 0, w, h).data; };
    const color = read(0), alpha = read(-h);
    for (let i = 0; i < alpha.length; i += 4) color[i + 3] = alpha[i];
    return {w, h, color};
  })();

  // One canvas for the model below the picture, and one for the light above it.
  class View {
    constructor(host, program = fragment, map = 'gas.webp') {
      this.host = host; this.program = program; this.map = map; [this.below, this.above] = host.querySelectorAll('canvas');
      this.pen = this.above.getContext('2d'); this.quality = 1; this.slow = 0;
    }
    size() {
      const ratio = this.ratio = Math.min(devicePixelRatio, 2);
      this.W = this.host.clientWidth; this.H = this.host.clientHeight;
      this.above.width = Math.round(this.W * ratio); this.above.height = Math.round(this.H * ratio);
    }
    async start() {
      const map = await loadGas(this.map), fresh = this.below.cloneNode();
      this.below.replaceWith(fresh); this.below = fresh;   // In our Safari test, a canvas that was already on the page got no WebGL. A fresh one did.
      const gl = fresh.getContext('webgl2', {antialias: false});
      if (!gl) throw Error('This browser has no WebGL 2.');
      fresh.addEventListener('webglcontextlost', event => { event.preventDefault(); this.gl = null; });
      fresh.addEventListener('webglcontextrestored', () => this.start().then(this.wake));
      const build = fragment => {
        const program = gl.createProgram();
        for (const [type, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
          const shader = gl.createShader(type);
          gl.shaderSource(shader, text); gl.compileShader(shader);
          if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
          gl.attachShader(program, shader);
        }
        gl.bindAttribLocation(program, 0, 'corner'); gl.linkProgram(program); gl.useProgram(program);
        return program;
      };
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      // The frame goes to a texture first. `paint` then adds the glow.
      const last = build(finish), scene = gl.createTexture(), target = gl.createFramebuffer();
      gl.uniform1i(gl.getUniformLocation(last, 'scene'), 2);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, scene);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
      const program = build(this.program);
      this.glow = {program, last, scene, target, w: 0, h: 0, ...Object.fromEntries(['size', 'level', 'share'].map(name => [name, gl.getUniformLocation(last, name)]))};
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, map.w, map.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(map.color.buffer));
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
      if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      this.at = Object.fromEntries(['eye', 'right', 'up', 'ahead', 'center', 'shift', 'turn', 'scale', 'bend', 'gain', 'clock',
        'rim', 'warm', 'reach', 'hole', 'stars', 'sky', 'near', 'energy', 'focal'].map(name => [name, gl.getUniformLocation(program, name)]));
      if (this.host.dataset.sky) {
        const image = new Image(); image.src = new URL('media/sky-map.webp', folder); await image.decode();
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image); gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.uniform1i(this.at.sky, 1);
      } else gl.uniform1i(this.at.sky, 0);
      this.gl = gl;
    }

    // Turn the angles of a pose into camera directions.
    aim(s) {
      const ca = Math.cos(s.az), sa = Math.sin(s.az), ce = Math.cos(s.el), se = Math.sin(s.el);
      s.far ??= R; s.eye = [s.far * ce * ca, s.far * ce * sa, s.far * se]; s.ahead = [-ce * ca, -ce * sa, -se];
      s.right = [-sa, ca, 0]; s.up = [-se * ca, -se * sa, ce];
      s.cr = Math.cos(s.roll); s.sr = Math.sin(s.roll);
      return this.pose = s;
    }
    project(q) {
      const s = this.pose, v = [q[0] - s.eye[0], q[1] - s.eye[1], q[2] - s.eye[2]], k = s.far / dot(v, s.ahead);
      const X = dot(v, s.right) * k - s.sx, Y = dot(v, s.up) * k - s.sy;
      return [s.x + (X * s.cr - Y * s.sr) * s.scale, s.y - (X * s.sr + Y * s.cr) * s.scale];
    }
    // How well the viewer sees a point: 0 behind the hole, less behind the gas.
    seen(q) {
      const {eye} = this.pose, d = [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]], t = clamp(-dot(eye, d) / dot(d, d));
      const clear = ease(1.94, 2.06, Math.hypot(eye[0] + t * d[0], eye[1] + t * d[1], eye[2] + t * d[2]));
      if (q[2] * eye[2] >= 0) return clear;
      const k = eye[2] / (eye[2] - q[2]), r = Math.hypot(eye[0] + k * d[0], eye[1] + k * d[1]);
      return clear * (1 - .45 * ease(4.8, 6.5, r) * ease(24, 12, r));
    }

    paint(clock) {
      const s = this.pose, {gl, at, W, H, pen: c} = this;
      c.setTransform(this.ratio, 0, 0, this.ratio, 0, 0); c.clearRect(0, 0, W, H);
      c.globalCompositeOperation = 'lighter'; c.lineJoin = 'round'; c.imageSmoothingQuality = 'high';
      if (!gl) return this.sketch();
      const ratio = Math.min(devicePixelRatio, s.sharp || (H > W ? 2 : 1.5)) * this.quality * (s.detail || (s.bend > 0 ? .8 : 1));
      const w = Math.round(W * ratio), h = Math.round(H * ratio);
      if (this.below.width !== w || this.below.height !== h) { this.below.width = w; this.below.height = h; }
      const {glow} = this; gl.activeTexture(gl.TEXTURE2);
      if (glow.w !== w || glow.h !== h) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, glow.w = w, glow.h = h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, glow.target); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, glow.scene, 0);
      }
      gl.viewport(0, 0, w, h); gl.useProgram(glow.program); gl.bindFramebuffer(gl.FRAMEBUFFER, glow.target);
      for (const name of ['eye', 'right', 'up', 'ahead']) gl.uniform3fv(at[name], s[name]);
      gl.uniform2f(at.center, s.x * ratio, (H - s.y) * ratio);
      gl.uniform2f(at.shift, s.sx, s.sy); gl.uniform2f(at.turn, s.cr, s.sr);
      for (const [name, value] of [['scale', s.scale * ratio], ['bend', s.bend], ['gain', s.gain], ['clock', clock],
        ['rim', s.rim ?? ease(.3, 0, s.bend)], ['warm', 1 - s.bend], ['reach', s.reach],
        ['hole', s.hole || .5], ['stars', s.stars || 0], ['near', s.near], ['energy', s.energy], ['focal', s.focal * ratio]]) gl.uniform1f(at[name], value);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.generateMipmap(gl.TEXTURE_2D); gl.useProgram(glow.last); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const level = Math.round(Math.log2(8 * ratio));
      gl.uniform2f(glow.size, w, h); gl.uniform2f(glow.level, level, level + 2); gl.uniform2f(glow.share, mix(.1, .2, s.bend), mix(.1, .22, s.bend));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    // Without WebGL, draw a plain flat disk.
    sketch() {
      const {pen: c, pose: s} = this, show = ease(.6, 0, s.bend);
      if (!show) return;
      const half = (from, gain) => {
        for (let r = 5.8; r < Math.min(23, s.reach); r += .5) {
          c.beginPath();
          for (let i = 0; i <= 40; i++) {
            const a = s.az + from + i / 40 * Math.PI;
            c.lineTo(...this.project([r * Math.cos(a), r * Math.sin(a), 0]));
          }
          const light = show * gain * ease(5, 7, r) * ease(24, 9, r) * (.62 + .38 * Math.sin(r * 9) * Math.sin(r * 23));
          c.strokeStyle = `rgba(${mix(235, 150, ease(8, 20, r))},${mix(190, 78, ease(8, 20, r))},${mix(140, 26, ease(8, 20, r))},${light})`;
          c.lineWidth = s.scale * .5 * Math.max(.3, Math.abs(Math.sin(s.el))); c.stroke();
        }
      };
      half(Math.PI / 2, .8);
      c.globalCompositeOperation = 'source-over'; c.fillStyle = `rgba(0,0,0,${show})`;
      c.beginPath(); c.arc(s.x, s.y, 2 * s.scale, 0, 7); c.fill();
      c.globalCompositeOperation = 'lighter';
      half(-Math.PI / 2, .8);
    }

    // The line on the screen: from the gas, around the hole, into the picture.
    // Without `rect`, the light leaves in its true direction and fades out.
    thread(ray, rect) {
      const out = [], stop = rect ? 23 : 70;
      for (const q of ray.out) {
        const r = Math.hypot(q[0], q[1], q[2]);
        if (r > 70 && !out.length) continue;               // starlight comes from far away
        const [x, y] = this.project(q), last = out.at(-1), edge = rect ? rect.x - rect.w * .53 : 1e9;
        const point = [x, y, this.seen(q) * (rect ? 1 : ease(64, 26, r)) * (ray.kind === 'stars' && q[0] < 0 ? ease(70, 30, r) : 1)];
        point.r = r;
        if (q[0] > 0 && out.length > 4 && (r > stop || x > edge)) {
          // Cut the line at one exact place. A cut at the nearest step makes the line shake.
          const t = Math.min(r > stop ? (stop - last.r) / (r - last.r) : 1, x > edge ? (edge - last[0]) / (x - last[0]) : 1);
          out.push(last.map((v, i) => mix(v, point[i], clamp(t)))); break;
        }
        out.push(point);
      }
      if (rect) {
        const n = out.length, [x1, y1] = out[n - 1];
        let i = n - 2; while (i > 0 && Math.hypot(x1 - out[i][0], y1 - out[i][1]) < rect.w * .04) i--;
        const [x0, y0] = out[i];
        const x3 = rect.x + (ray.from[0] - .5) * rect.w, y3 = rect.y + (ray.from[1] - .5) * rect.w * 9 / 16;
        const reach = Math.hypot(x3 - x1, y3 - y1) * .4 / (Math.hypot(x1 - x0, y1 - y0) || 1);
        const ax = x1 + (x1 - x0) * reach, ay = y1 + (y1 - y0) * reach, bx = x3 - (x3 - x1) * .42, by = y3 - (y3 - y1) * .42;
        for (let k = 1; k <= 28; k++) {
          const t = k / 28, m = 1 - t, A = m * m * m, B = 3 * m * m * t, C = 3 * m * t * t, D = t * t * t;
          out.push([A * x1 + B * ax + C * bx + D * x3, A * y1 + B * ay + C * by + D * y3, 1]);
        }
      }
      let length = 0;
      out.forEach((q, i) => { if (i) length += Math.hypot(q[0] - out[i - 1][0], q[1] - out[i - 1][1]); q[3] = length; });
      out.total = length; out.kind = ray.kind;
      return out;
    }
    stroke(line, {reveal = 1, strength = 1, clock = -1}) {
      const c = this.pen, end = line.total * reveal, tint = tints[line.kind];
      if (end <= 0 || strength <= .01) return;
      for (const [width, alpha] of [[13, .05], [6, .12], [1.9, .95]]) {
        c.lineWidth = width;
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1], b = line[i];
          if (a[3] > end) break;
          const t = clamp((end - a[3]) / (b[3] - a[3] || 1));
          let light = (a[2] + b[2]) / 2 * strength * alpha;
          if (clock >= 0) {                                // bright packets of light move toward the camera
            const wake = clamp((((a[3] - clock * 17) % 420 + 420) % 420 - 290) / 130);
            light *= .62 + 1.1 * wake * wake;
          }
          if (reveal < 1) light *= 1 + 1.2 * Math.exp(-(end - a[3]) / 60);
          if (light < .004) continue;
          c.strokeStyle = `rgba(${tint},${Math.min(1, light)})`;
          c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(mix(a[0], b[0], t), mix(a[1], b[1], t)); c.stroke();
        }
      }
    }
    // A faint line, one straight piece at a time. Long shapes are very slow to draw on a sharp screen.
    trace(line, alpha) {
      const c = this.pen; c.lineWidth = 1.2;
      for (let i = 1, from = line[0]; i < line.length; i++) {
        const to = line[i], light = alpha * to[2]; if (to[3] - from[3] < 8 && i < line.length - 1) continue;
        if (light > .01) {
          c.strokeStyle = `rgba(${tints[line.kind]},${light.toFixed(2)})`;
          c.beginPath(); c.moveTo(from[0], from[1]); c.lineTo(to[0], to[1]); c.stroke();
        }
        from = to;
      }
    }
    spark(x, y, size, alpha) {
      if (alpha <= .01) return;
      const c = this.pen, g = c.createRadialGradient(x, y, 0, x, y, size);
      g.addColorStop(0, `rgba(255,232,200,${alpha})`); g.addColorStop(.14, `rgba(255,232,200,${alpha * .5})`); g.addColorStop(.4, `rgba(255,232,200,${alpha * .13})`); g.addColorStop(.7, `rgba(255,232,200,${alpha * .03})`); g.addColorStop(1, 'rgba(255,232,200,0)');
      c.fillStyle = g; c.fillRect(x - size, y - size, size * 2, size * 2);
    }
    label(el, x, y, opacity) {
      el.style.opacity = opacity;
      el.style.transform = `translate(${clamp(x, 34, this.W - 60)}px, ${y}px) translate(-50%, -50%)`;
    }

    // Draw while the view is on the screen. `frame` returns false when nothing moves.
    run(frame) {
      let queued = 0, last = 0, on = false, begun = false;
      const tick = now => {
        queued = 0;
        const seconds = Math.min(.1, (now - last) / 1000); last = now;
        if (!this.W) this.size();
        const moving = frame(now, seconds);
        // Lower the resolution if this device cannot keep up.
        this.slow = seconds > .024 && seconds < .1 ? this.slow + 1 : Math.max(0, this.slow - .5);
        if (this.slow > 18 && this.quality > .45) { this.quality *= .82; this.slow = 0; }
        if (on && moving && !document.hidden) this.wake();
      };
      this.wake = () => { if (!queued) queued = requestAnimationFrame(tick); };
      // Load when the view is near the screen. Draw only when it is on the screen.
      new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting || begun) return;
        begun = true; this.start().catch(error => { this.flat = true; console.warn('Orbit: no 3D model.', error.message); }).then(this.wake);
      }, {rootMargin: '50% 0px'}).observe(this.host);
      new IntersectionObserver(([entry]) => { on = entry.isIntersecting; if (on) this.wake(); }, {rootMargin: '2% 0px'}).observe(this.host);
      addEventListener('resize', () => { this.size(); this.wake(); });
      addEventListener('scroll', () => { if (on) this.wake(); }, {passive: true});
      document.addEventListener('visibilitychange', () => { if (on) this.wake(); });
    }
  }
  const tints = {gas: '255,222,174', stars: '165,200,255', hole: '190,184,200'};
  const rayOf = (x, y) => { const ray = traceLight(x, y); ray.from = [x, y]; ray.out = ray.path.slice().reverse(); return ray; };

  return {get, still, rad, clamp, ease, mix, dot, film, side, span, head, light, View, rayOf};
})();
