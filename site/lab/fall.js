'use strict';

// The fourth experiment: the view of somebody who falls into the hole.
// The fall follows the real equation of motion, r'' = -1 / r², in the visitor's own time.
// Only the speed of the film is changed, so that the last part does not pass in a moment.
// The colors are not shifted, so people can compare the pictures.
{
  const {get, still, clamp, ease, mix, head, light, View} = Hole, {tell, lab, opened} = Lab;
  const ship = get('ship'), go = get('go'), depths = get('depths'), dot = depths.querySelector('b');
  const START = 40, HIGH = 24 * Math.PI / 180, CRITICAL = Math.sqrt(27);

  // Gas for close views, made with Astra: one finer map, two thin layers that slide past each other,
  // and fine grain near the hole.
  const gas = `
    uniform float near, energy, focal;
    vec4 texel(vec2 uv, vec2 dx, vec2 dy, float turns, float shear, float detail) {
      // The filter follows the orbit too, including the change of speed with radius.
      uv.x -= turns;
      dx.x += shear * dx.y;
      dy.x += shear * dy.y;
      vec4 t = textureGrad(gas, uv, dx, dy);
      t.rgb = t.rgb * t.rgb * t.rgb * 24.;
      if (detail > 0.) {
        // Reuse only the fine structure of the bright band. Two full turns keep x periodic.
        vec2 zoom = vec2(2., 2.32), p = uv * zoom + vec2(.17, .18);
        float grain = textureGrad(gas, p, dx * zoom, dy * zoom).r - textureLod(gas, p, 5.).r;
        t.rgb *= exp2(clamp(11. * grain, -1.9, 1.8) * detail);
      }
      return t;
    }
    // Light and opacity of the disk where a ray crosses it.
    vec4 shade(vec2 at, vec2 dx, vec2 dy, float slant) {
      float r = length(at);
      if (r < r0 || r > 26.) return vec4(0);
      vec2 a = vec2(-at.y, at.x) / (r * r * tau), b = at / (r * r * span);
      dx = vec2(dot(a, dx), dot(b, dx)); dy = vec2(dot(a, dy), dot(b, dy));
      vec2 uv = vec2(atan(at.y, at.x) / tau + .5, log(r / r0) / span);
      float omega = 1. / (r * sqrt(r) + .19), rate = period * omega / tau;
      float shear = 1.5 * span * rate * (1. - .19 * omega);

      // Offset the two thin layers along the local sight line. Fade at grazing incidence.
      float footprint = max(dot(dx, dx), dot(dy, dy));
      float resolved = 1. - smoothstep(1e-7, 4e-6, footprint);
      float detail = resolved * (1. - smoothstep(.191, .311, uv.y));
      vec2 view = (eye.xy - at / near) / max(eye.z, .04);
      vec2 offset = .0026 * r * vec2(dot(a, view), dot(b, view)) * smoothstep(.10, .35, slant) * resolved;

      // Both ages are positive. Each wraps at zero weight and zero weight slope.
      float f = fract(clock / period + .5), g = fract(f + .5), w = smoothstep(0., 1., 1. - abs(2. * f - 1.));
      vec4 one = texel(uv + offset, dx, dy, f * rate, f * shear, detail);
      vec4 two = texel(uv - offset, dx, dy, g * rate, g * shear, detail);
      vec4 t = mix(two, one, w);
      float through = min(1. / max(slant, .02), 14.), thin = clamp(t.a, .0005, .995);
      float a2 = 1. - pow(1. - thin, through);
      return vec4(t.rgb / thin * a2, a2) * (reach > 25.9 ? 1. : smoothstep(reach, reach * .6, r));
    }
    `;

  // Each pixel looks in one direction. `energy` is 1 for a fall from far away, and
  // sqrt(1 - 2 / r) for somebody who stands still. It stays the same during a free fall.
  const program = head + gas + light + `
    int march(vec3 d, out vec3 hits[3], out float seen, out vec3 away) {
      vec3 e1 = normalize(eye); float c = -dot(d, e1), s = max(sqrt(max(1. - c * c, 0.)), 1e-4); vec3 e2 = (d + c * e1) / s;
      float u = 1. / near, inward = sqrt(max(energy * energy - 1. + 2. * u, 0.));
      float w = (energy * c - inward) / (near * s), angle = 0., h = .045, limit = max(.5, u) * 1.00001;
      float next = atan(-e1.z, e2.z); if (next <= 0.) next += pi;
      float acc = -u + 3. * u * u; int n = 0;
      hits = vec3[3](vec3(0), vec3(0), vec3(0)); seen = 0.; away = vec3(0);
      if (energy - inward * c <= 0.) return 0;             // no light from outside can arrive from here
      for (int i = 0; i < 260; i++) {
        float u1 = u + h * w + .5 * h * h * acc, acc1 = -u1 + 3. * u1 * u1, w1 = w + .5 * h * (acc + acc1);
        if (next < angle + h && n < 3) {
          float t = (next - angle) / h, uc = u + t * (u1 - u) + .5 * h * h * acc * t * (t - 1.), wc = mix(w, w1, t);
          if (uc > 0. && uc < limit) {
            vec3 q = cos(next) * e1 + sin(next) * e2;
            hits[n++] = vec3(q.xy / uc, abs(-sin(next) * e1.z + cos(next) * e2.z) / sqrt(1. + wc * wc / (uc * uc)));
          }
          next += pi;
        }
        if (u1 < 0.) { float end = angle + h * u / (u - u1); away = cos(end) * e1 + sin(end) * e2; seen = 1.; }
        if (u1 > limit || u1 < 0.) break;
        u = u1; w = w1; acc = acc1; angle += h;
      }
      return n;
    }
    void main() {
      vec2 p = (gl_FragCoord.xy - center) / focal;
      vec3 d = normalize(ahead + right * p.x + up * p.y), hits[3], away; float seen; int n = march(d, hits, seen, away);
      vec3 sx = dFdx(away), sy = dFdy(away), sum = vec3(0); float clear = 1.; vec4 c;
      vec2 ax = dFdx(hits[0].xy), ay = dFdy(hits[0].xy), bx = dFdx(hits[1].xy), by = dFdy(hits[1].xy), cx = dFdx(hits[2].xy), cy = dFdy(hits[2].xy);
      if (n > 0) { c = shade(hits[0].xy, ax, ay, hits[0].z); sum += c.rgb * clear; clear *= 1. - c.a; }
      // The thin ring is only a few pixels wide. Near it, use more rays. (The next ring is thinner than a pixel.)
      float toward = -dot(d, normalize(eye)), inward = sqrt(max(energy * energy - 1. + 2. / near, 0.)), e = energy - inward * toward;
      float aim = near * sqrt(max(1. - toward * toward, 0.)) / e, wide = fwidth(aim);
      vec2 out_ = vec2(dFdx(toward), dFdy(toward)); out_ /= max(length(out_), 1e-9);
      if (e > 0. && abs(aim - 5.25) < .12 + 2. * wide) {
        vec3 ring = vec3(0), at[3], w; float m, veil = 0.;
        for (int i = 0; i < 10; i++) {
          vec2 q = p + out_ * ((float(i) + .5) / 5. - 1.) / focal;
          int k = march(normalize(ahead + right * q.x + up * q.y), at, m, w); float left = 1., near1 = 1. - abs((float(i) + .5) / 5. - 1.);
          for (int j = 1; j < min(k, 2); j++) { c = shade(at[j].xy, vec2(1, 0), vec2(0, 1), at[j].z); ring += c.rgb * left * near1 / 5.; left *= 1. - c.a; }
          veil += left * near1 / 5.;
        }
        sum += ring * clear; clear *= veil;
      } else {
        if (n > 1) { c = shade(hits[1].xy, bx, by, hits[1].z); sum += c.rgb * clear; clear *= 1. - c.a; }
        if (n > 2) { c = shade(hits[2].xy, cx, cy, hits[2].z); sum += c.rgb * clear; clear *= 1. - c.a; }
      }
      if (seen > 0.) sum += heaven(normalize(away), sx, sy) * clear * stars;
      color = vec4(tone(sum * .349 * gain * vec3(1, .97, 1.05)), 1);
    }`;
  const view = new View(ship, program, 'gas-near.webp');

  let r = START, v = 0, state = 'wait', burning = false, clock = 0, tilt = 0, late = false;
  const energy = () => Math.sqrt(Math.max(0, v * v + 1 - 2 / r));

  // The angle between straight ahead to the hole and the edge of the dark.
  function dark() {
    const E = energy(), s = Math.sqrt(Math.max(0, E * E - 1 + 2 / r));
    const hidden = a => {
      const c = Math.cos(a), w = E * c - s, e = E - s * c, b = r * Math.sin(a) / e;
      return e <= 0 || (r > 3 ? w > 0 && b < CRITICAL : w > 0 || b > CRITICAL);
    };
    let a = 0, b = Math.PI;
    for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (hidden(m)) a = m; else b = m; }
    return a;
  }

  function move(seconds) {
    for (let i = 0; i < 12; i++) {
      const own = .2 * r ** 1.5 * (1 + ease(8, 30, r)) * seconds / 12;   // the visitor's own time
      if (burning && r > 2) v -= v * (1 - Math.exp(-seconds / 12 * 3.4)); else v -= own / (r * r);
      r = Math.max(.02, r + v * own);
    }
    if (burning && r > 2 && Math.abs(v) < .004) v = 0;
    if (r < .12) { state = 'end'; burn(false); label(); }
  }

  function story() {
    const stop = burning && r > 2 && v > -.12;
    if (state === 'end') return tell('fall', 'You reach the center.', 'Nobody knows what happens here. The equations end at this point.');
    if (r < 2 && late) return tell('fall', 'The engines cannot help now.', 'Inside the hole, every path leads to the center, even the path of light.');
    if (r < 2) return tell('fall', 'You passed the point of no return.', 'It is called the event horizon. Nothing looks different here, but nothing can bring you back.');
    if (stop) return r > 5 ? tell('fall', 'You hover.', 'From here you can still leave. Let go, and stop again closer to the hole.')
      : r > 2.45 ? tell('fall', 'The dark grows.', 'More and more light falls into the hole before it can reach you. Let go, and stop even closer.')
      : tell('fall', 'The sky closes behind you.', 'Almost every path of light now ends in the hole. All the stars squeeze into one circle.');
    if (r > 14) return tell('fall', 'You are falling.', 'You feel no weight at all. Hold the button to stop.');
    if (r > 5) return tell('fall', 'You fall faster.', 'The hole bends the light of the disk all around you. Hold the button to stop.');
    tell('fall', 'The point of no return is close.', 'Hold the button now, and watch the sky.');
  }
  function label() {
    const text = view.gl ? {wait: 'Let go', fall: 'Hold to stop', end: 'Fall again'}[state] : 'Loading…';
    if (go.textContent !== text) { go.firstChild.textContent = text; go.disabled = !view.gl; }
  }
  function burn(on) { burning = on; lab.classList.toggle('burning', on); if (on && r < 2) late = true; view.wake(); }
  function press() {
    if (!view.gl) return;
    if (state === 'fall') return burn(true);
    r = START; v = 0; late = false; state = 'fall'; label(); lab.classList.add('used'); view.wake();
  }
  // Press the button, or anywhere on the picture.
  for (const el of [go, ship]) {
    el.onpointerdown = event => { if (event.button || el === ship && state !== 'fall') return; el.setPointerCapture(event.pointerId); press(); };
    el.onpointerup = el.onpointercancel = () => burn(false);
  }
  go.onkeydown = event => { if (/^( |Enter)$/.test(event.key)) { event.preventDefault(); if (!event.repeat) press(); } };
  go.onkeyup = go.onblur = () => burn(false);
  go.oncontextmenu = event => event.preventDefault();

  opened.push(name => {
    const on = name === 'fall';
    ship.hidden = go.hidden = depths.hidden = !on; state = 'wait'; r = START; v = 0; tilt = 0; late = false; burn(false); label();
  });

  view.run((time, seconds) => {
    if (ship.hidden) return false;
    if (view.flat) {
      go.hidden = depths.hidden = true; lab.classList.add('used');
      tell('fall', 'This needs 3D graphics.', 'Your browser has WebGL 2 turned off. The other experiments still work.');
      return false;
    }
    label(); if (!view.gl) return false;                   // the picture is not here yet
    if (state === 'fall') { move(seconds); story(); }
    clock += still.matches ? 0 : seconds * 4;
    const {W, H} = view, tall = H > W, hidden = dark() * 180 / Math.PI;
    // As the dark grows, the camera turns from the hole to the stars behind you, so its edge stays in view.
    const goal = (hidden < 90 ? Math.max(0, hidden - 30) * 5 / 3 : Math.min(180, 100 + (hidden - 90) * 1.4)) * Math.PI / 180;
    tilt += (goal - tilt) * (still.matches ? 1 : 1 - Math.exp(-seconds * 3));
    const ce = Math.cos(HIGH), se = Math.sin(HIGH), ct = Math.cos(tilt), st = Math.sin(tilt), box = Lab.words.getBoundingClientRect();
    view.pose = {
      eye: [ce, 0, se], right: [0, 1, 0], ahead: [-ce * ct - se * st, 0, -se * ct + ce * st], up: [-se * ct + ce * st, 0, ce * ct + se * st],
      x: tall ? W / 2 : mix(W / 2, W * .6, .9), y: tall ? (56 + box.top) / 2 : H / 2, sx: 0, sy: 0, cr: 1, sr: 0, scale: 1,
      bend: 1, gain: 1.5, hole: .5, stars: 1, rim: 0, reach: 26, sharp: 2, detail: 1,
      near: r, energy: energy(), focal: tall ? W * .62 : H * .62,
    };
    view.paint(clock);
    go.style.bottom = tall ? `${H - box.top + 14}px` : ''; depths.style.height = tall ? `${Math.min(190, box.top - 166)}px` : '';
    ship.style.setProperty('--end', r < .9 ? ease(.9, .15, r) : 0);
    // The small map at the side: the distance to the edge, and then to the center.
    dot.style.top = `${r > 2 ? 72 * (1 - Math.log(r / 2) / Math.log(START / 2)) : 100 - 14 * r}%`;
    return state === 'fall' || !still.matches;
  });
}
