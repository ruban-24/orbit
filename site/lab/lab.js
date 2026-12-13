'use strict';

// The lab: four questions about one live black hole, and one thing to move in each.
// Nothing changes until a visitor moves it. `fall.js` draws the fourth experiment.
// This black hole does not spin. Units: G = c = 1, and its mass is 1 at full
// gravity, so its radius is 2.
const Lab = (() => {
  const {get, still, rad, clamp, ease, mix, dot, side, View} = Hole;
  const lab = get('lab'), space = get('space'), words = get('words'), handle = get('handle');
  const view = new View(space), far = 80, edge = Math.sqrt(27) / 2;     // light closer than 2.598 radii falls in
  const wants = {aim: 4.6, mass: 1, depth: .93, x: 0, y: 0, scale: 0}, now = {};
  let mode = 'light', place, held = false, clock = 0, low = 0, high = 0;

  // ---- how the camera sees a point near the hole ----
  // Follow rays from the camera at many distances from the center. To draw a point,
  // find the ray that reaches it. So each line sits where a real camera would see it.
  const N = 320, K = 66, H = 1 / 20, table = Array.from({length: N}, () => new Float32Array(K)), width = i => 75 * (i / (N - 1)) ** 1.5;
  let made = -1;
  function lens(mass) {
    if (Math.abs(made - mass) < 1e-5) return;
    made = mass;
    for (let i = 0; i < N; i++) {
      const row = table[i]; let u = 1 / far, w = 1 / Math.max(width(i), .02), a = -u + 3 * mass * u * u;
      for (let k = 0; k < K; k++) {
        row[k] = u;
        if (u > 3) { row.fill(3, k); break; }
        u += H * w + .5 * H * H * a; const b = -u + 3 * mass * u * u; w += .5 * H * (a + b); a = b;
      }
    }
  }
  const read = (i, angle) => { const k = clamp(angle / H, 0, K - 1.001), j = Math.floor(k); return mix(table[i][j], table[i][j + 1], k - j); };
  function see(q) {
    const s = view.pose, r = Math.hypot(...q), e = s.eye.map(v => v / far), c = dot(q, e) / r, angle = Math.acos(clamp(c, -1, 1));
    let a = 0, b = N - 1;
    while (b - a > 1) { const m = a + b >> 1; if (read(m, angle) > 1 / r) a = m; else b = m; }
    const ua = read(a, angle), ub = read(b, angle), t = clamp((ua - 1 / r) / (ua - ub || 1)), out = mix(width(a), width(b), t);
    const side = [0, 1, 2].map(i => q[i] / r - c * e[i]), n = Math.hypot(...side) || 1;
    const X = dot(side, s.right) / n * out, Y = dot(side, s.up) / n * out;
    // Gas between this point and the camera hides part of the light.
    let cross = Math.atan2(-e[2], side[2] / n), light = 1; if (cross <= 0) cross += Math.PI;
    if (cross < angle) { const u = mix(read(a, cross), read(b, cross), t), g = u > 0 ? 1 / u : 99; light = 1 - .62 * ease(4.6, 6, g) * ease(24, 14, g); }
    return [s.x + X * s.scale, s.y - Y * s.scale, light];
  }

  // ---- light ----
  // A ray that comes from far away and aims to pass the center at a distance b.
  function shoot(b, mass, step = .01) {
    const points = [], sign = Math.sign(b) || 1, hole = mass > 1e-6 ? .5 / mass : 1e9;
    let u = 0, w = 1 / Math.max(Math.abs(b), 1e-4), a = 0, angle = 0;
    for (let i = 0; i < 40 / step; i++) {
      const v = u + step * w + .5 * step * step * a, c = -v + 3 * mass * v * v, f = w + .5 * step * (a + c);
      if (v < 0) { angle += step * u / (u - v); return {points, sign, angle, turns: angle - Math.PI}; }
      u = v; w = f; a = c; angle += step;
      if (u > hole) return {points, sign, angle, turns: null};
      if (u > 1 / 90) points.push([-Math.cos(angle) / u, sign * Math.sin(angle) / u]);
    }
    return {points, sign, angle, turns: null};
  }
  const world = ([x, z]) => [0, x, z];
  // The line on the screen, in even steps. The light starts at the lamp.
  function line(ray, lamp) {
    const out = []; let last, total = 0;
    const first = ray.points.findIndex(p => p[0] > lamp[0]), points = [lamp, ...ray.points.slice(Math.max(0, first))];
    points.forEach((p, i) => {
      const r = Math.hypot(...p); if (r > 62) return;
      const q = see(world(p)), d = last ? Math.hypot(q[0] - last[0], q[1] - last[1]) : 99;
      if (d < 4 && i < points.length - 1) return;
      if (last) total += d;
      out.push([q[0], q[1], q[2] * ease(62, 40, r), total]); last = q;
    });
    out.total = total; out.kind = 'stars';
    return out;
  }
  // The lamp is on the path, a fixed distance to the left of the hole.
  const lampAt = b => {
    const x = -place.lamp, {points} = shoot(b, 1, .02);
    for (let i = 1; i < points.length; i++) if (points[i][0] > x) {
      const [p, q] = [points[i - 1], points[i]], t = (x - p[0]) / (q[0] - p[0]);
      return [x, mix(p[1], q[1], clamp(t))];
    }
    return [x, b];
  };

  // Without WebGL, draw the disk as bent circles around the shadow.
  function wires(mass) {
    const c = view.pen;
    for (let r = 5; r < 23; r += 1.5) {
      let p; for (let i = 0; i <= 90; i++) {
        const t = i / 45 * Math.PI, q = see([r * Math.cos(t), r * Math.sin(t), 0]);
        if (p) { c.strokeStyle = `rgba(255,${205 - r * 4},${160 - r * 5},${.75 * q[2] * ease(27, 8, r)})`; c.lineWidth = 1.6; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); }
        p = q;
      }
    }
    c.strokeStyle = '#ffe9cd99'; c.beginPath(); c.arc(view.pose.x, view.pose.y, 5.2 * mass * view.pose.scale, 0, 7); c.stroke();
  }

  // ---- time ----
  const spread = depth => 1 + .001 * (5200 ** clamp(depth));             // more room close to the hole
  const rate = r => Math.sqrt(1 - 1 / r);
  const clockAt = r => [0, 0, 2 * r];
  const span = h => {
    if (h >= 47.5) return `${Math.round(h / 24)} days`;
    if (h >= 10) return `${Math.round(h)} hours`;
    const m = Math.round(h * 60), a = Math.floor(m / 60), b = m % 60;
    return `${a} ${a > 1 ? 'hours' : 'hour'}${b ? ` ${b} min` : ''}`;
  };
  // Light from the low clock gets redder and dimmer by the same factor.
  const tint = f => [255, mix(58, 243, ease(0, .95, f)), mix(20, 226, ease(.2, 1, f))].map(Math.round).join(',');
  function dial(x, y, size, turns, color, light) {
    const c = view.pen; c.globalCompositeOperation = 'source-over'; c.globalAlpha = light; c.lineCap = 'round';
    c.fillStyle = '#08070b'; c.strokeStyle = `rgb(${color})`; c.lineWidth = 2; c.beginPath(); c.arc(x, y, size, 0, 7); c.fill(); c.stroke();
    const hand = (turn, from, to, wide) => { const a = turn * 2 * Math.PI, u = Math.sin(a), v = -Math.cos(a); c.lineWidth = wide; c.beginPath(); c.moveTo(x + u * size * from, y + v * size * from); c.lineTo(x + u * size * to, y + v * size * to); c.stroke(); };
    for (let i = 0; i < 12; i++) hand(i / 12, i % 3 ? .84 : .76, .88, 1.2);
    hand(turns / 12, -.1, .48, 3); hand(turns, -.14, .72, 2);
    c.globalAlpha = 1; c.globalCompositeOperation = 'lighter'; c.lineCap = 'butt';
  }

  // ---- what the visitor found, in plain words ----
  const shown = new Map();
  function tell(name, answer, why) {
    const key = answer + why; if (shown.get(name) === key) return;
    shown.set(name, key); const box = get(name);
    box.querySelector('.answer').innerHTML = answer; box.querySelector('.why').textContent = why;
  }
  function tellLight(ray) {
    const turn = ray.turns === null ? null : ray.turns / rad;
    if (turn === null) tell('light', 'It falls in.', 'This light came too close, so it can never leave. That is why the middle is black.');
    else if (turn > 300) tell('light', 'Yes. It goes all the way around.', 'At just this distance, gravity is strong enough to turn light in a full circle. The thin bright ring is light like this.');
    else if (turn > 225) tell('light', 'It goes most of the way around.', 'You are very close now. Move the light a little more toward the hole.');
    else if (turn > 130) tell('light', 'It turns back.', `Gravity turned this light by ${Math.round(turn)}°. It leaves on the side that it came from.`);
    else if (turn > 45) tell('light', 'It bends a lot.', `Gravity turned this light by ${Math.round(turn)}°. Closer to the hole, gravity is stronger.`);
    else tell('light', 'It bends a little.', `Gravity turned this light by ${Math.round(turn)}°. Move it closer to the hole.`);
    get('aim').setAttribute('aria-valuetext', get('light').querySelector('.answer').textContent);
  }
  function tellGravity(mass) {
    if (mass < .015) tell('gravity', 'One flat disk.', 'There is no hole now, and light travels straight. You see the disk as it really is.');
    else if (mass < .4) tell('gravity', 'The arcs close.', 'The hole is smaller, and light bends less. Go all the way to zero.');
    else if (mass < .97) tell('gravity', 'The arcs shrink.', 'Both arcs are the far side of the same disk. Gravity bends its light over and under the hole.');
    else tell('gravity', 'One disk, seen three times.', 'You see it in front, above and below the hole, because gravity bends its light.');
    get('mass').setAttribute('aria-valuetext', `${Math.round(mass * 100)} percent`);
  }
  function tellTime(r) {
    const h = span(1 / rate(r));
    tell('time', `One hour here is <b>${h}</b> far away.`, r > 2.2 ? 'Time is already a little slower here. Go lower.'
      : r > 1.04 ? 'Nobody near this clock feels a change. Only a comparison shows it.'
      : 'Time almost stops here. The clock looks red and dim, because its light loses energy.');
    get('depth').setAttribute('aria-valuetext', `One hour here is ${h} far away`);
  }

  // ---- layout ----
  function layout() {
    const {W, H} = view, tall = H > W, box = words.getBoundingClientRect(), time = mode === 'time';
    const free = tall ? {x: 0, w: W, y: 56, h: box.top - 60} : {x: box.right, w: W - box.right, y: 0, h: H};
    wants.x = free.x + free.w * (tall ? .5 : .52); wants.y = free.y + free.h * (time ? .66 : .5);
    wants.scale = Math.min(free.w / (tall ? 33 : 48), free.h / (time ? 25 : tall ? 25 : 27));
    place = {W, H, mode, tall, lamp: (wants.x - free.x - (tall ? 34 : 44)) / wants.scale - 1.3, top: tall ? 88 : Math.max(66, H * .1), dial: Math.min(30, H / 22, W / 15)};
  }

  // ---- hands on ----
  const use = () => { lab.classList.add('used'); view.wake(); };
  const track = v => see(mode === 'light' ? world(lampAt(v * 2)) : clockAt(spread(v)));
  // Find the value that puts the light, or the clock, at the height of the pointer.
  function follow(y) {
    let [a, b] = mode === 'light' ? [6, -6] : [1, 0], goal = y;
    if (mode === 'light') for (const ring of [edge, -edge]) {
      // Only a very thin band of light goes all the way around. Slow down there, so people can find it.
      const at = track(ring * 1.0007)[1], off = y - at; if (Math.abs(off) < 20) goal = at + off ** 3 / 400;
    }
    for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (track(m)[1] < goal) a = m; else b = m; }
    wants[mode === 'light' ? 'aim' : 'depth'] = (a + b) / 2; use();
  }
  space.onpointerdown = event => {
    if (event.button || held || mode === 'gravity') return;
    held = event.pointerId; space.setPointerCapture(held); lab.classList.add('held'); follow(event.clientY);
  };
  space.onpointermove = event => { if (event.pointerId === held) follow(event.clientY); };
  space.onpointerup = space.onpointercancel = event => { if (event.pointerId === held) { held = false; lab.classList.remove('held'); } };
  for (const id of ['aim', 'mass', 'depth']) {
    const input = get(id);
    input.oninput = () => { wants[id] = +input.value; use(); };
    input.onfocus = () => handle.classList.toggle('focus', input.matches(':focus-visible'));
    input.onblur = () => handle.classList.remove('focus');
    input.onkeydown = event => {                           // small steps, so the keys can find the ring too
      const step = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1}[event.key]; if (!step || event.metaKey || event.ctrlKey) return;
      event.preventDefault();
      const size = id === 'aim' ? (event.shiftKey ? .0004 : Math.abs(Math.abs(wants.aim) - edge) < .12 ? .004 : .1) : event.shiftKey ? .002 : .02;
      input.value = wants[id] = clamp(wants[id] + step * size, +input.min, +input.max); use();
    };
  }

  const tabs = [...document.querySelectorAll('nav button')], opened = [];
  function open(name) {
    mode = name; held = false; low = high = 0; lab.dataset.view = name; lab.classList.remove('used', 'held');
    for (const tab of tabs) { const on = tab.id === 'tab-' + name; tab.ariaSelected = on; tab.tabIndex = on ? 0 : -1; get(tab.getAttribute('aria-controls')).hidden = !on; }
    Object.assign(wants, {aim: 4.6, mass: 1, depth: .93});
    space.hidden = name === 'fall'; place = null;
    for (const f of opened) f(name);
    view.wake();
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => { const name = tab.id.slice(4); if (mode !== name) { history.replaceState(null, '', '#' + name); open(name); } };
    tab.onkeydown = event => { const by = {ArrowLeft: -1, ArrowRight: 1}[event.key]; if (by) { const next = tabs[(i + by + tabs.length) % tabs.length]; next.focus(); next.click(); } };
  });

  // ---- every frame ----
  const speed = {aim: 20, mass: 14, depth: 20, x: 5, y: 5, scale: 4};
  view.run((time, seconds) => {
    if (mode === 'fall') return false;
    if (place?.W !== view.W || place?.H !== view.H || place?.mode !== mode) layout();
    if (now.aim === undefined) Object.assign(now, wants, still.matches ? {} : {scale: wants.scale * 1.5});
    for (const key in wants) {
      const gap = wants[key] - now[key], small = key === 'x' || key === 'y' ? .05 : 1e-6;
      now[key] = Math.abs(gap) < small || still.matches ? wants[key] : now[key] + gap * (1 - Math.exp(-seconds * speed[key]));
    }
    for (const id of ['aim', 'mass', 'depth']) if (+get(id).value !== wants[id]) get(id).value = wants[id];

    const mass = now.mass, step = still.matches ? 0 : seconds;
    clock += step * 5 * Math.sqrt(mass);
    lens(mass);
    view.aim({...side, far, az: 0, el: 7 * rad, bend: mass, gain: 1.5, hole: mass > .001 ? .5 / mass : 1e4, stars: 1, rim: 0, sharp: 2, detail: 1, x: now.x, y: now.y, scale: now.scale});
    view.paint(clock); if (view.flat) wires(mass);
    let at = [0, 0];
    if (mode === 'light') {
      const b = now.aim * 2, ray = shoot(b, 1), lamp = lampAt(b);
      view.stroke(line(ray, lamp), {clock: still.matches ? -1 : clock * 1.6});
      at = see(world(lamp)); view.spark(at[0], at[1], 46, .95); tellLight(ray);
    } else if (mode === 'gravity') tellGravity(mass);
    else {
      const r = spread(now.depth), f = rate(r), c = view.pen, color = tint(f), size = place.dial, x = now.x, y = place.top;
      high += step / 15; low += step / 15 * f;             // one hour far away takes 15 seconds
      at = see(clockAt(r));
      c.lineWidth = 1.2; c.strokeStyle = 'rgba(230,220,205,.4)'; c.beginPath(); c.moveTo(x, y + size); c.lineTo(x, Math.max(y + size, at[1] - size)); c.stroke();
      view.spark(at[0], at[1], size * 3, .25 + .35 * f);
      dial(x, y, size, high, '238,243,255', 1); dial(at[0], at[1], size, low, color, .5 + .5 * Math.sqrt(f));
      view.label(get('far-label'), x - size - 44, y, 1); view.label(get('here-label'), at[0] - size - 28, at[1], 1);
      tellTime(r);
    }
    if (mode !== 'time') for (const id of ['far-label', 'here-label']) get(id).style.opacity = 0;
    handle.style.transform = `translate(${at[0]}px, ${at[1]}px)`;
    return !still.matches || held !== false;
  });
  const fromLink = () => { const name = location.hash.slice(1); open(tabs.some(t => t.id === 'tab-' + name) ? name : 'light'); };
  addEventListener('DOMContentLoaded', fromLink); addEventListener('hashchange', fromLink);
  return {tell, lab, words, opened};
})();
