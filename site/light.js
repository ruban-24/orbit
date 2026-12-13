'use strict';

// The scroll story, and the panel where visitors move the light.
{
  const {get, still, rad, clamp, ease, mix, film, side, span, View, rayOf} = Hole;

  // ---- the story: scroll moves it from step to step ----
  {
    const scene = get('scene'), bench = get('bench'), frame = get('frame'), told = bench.querySelector('.told');
    const lit = [...frame.querySelectorAll('i')], ticks = [...bench.querySelectorAll('.ticks i')];
    const steps = [...bench.querySelectorAll('li')], labels = [...bench.querySelectorAll('.label')];
    const view = new View(bench);
    const poses = [film, {...side, az: -34 * rad, el: 25 * rad, gain: .5}, side, {...side, el: 10 * rad},
      {...side, az: -78 * rad}, {...side, az: -88 * rad, el: 12 * rad, reach: 13, gain: .17}];
    const zoom = [1, 1, 1, 1, 1, 1.6], lengths = [1.35, .9, .75, .7, .8], rest = .35;  // how far to scroll for each step
    const total = lengths.reduce((a, b) => a + b) + rest, end = lengths.length;
    const rays = {2: rayOf(.5, .17), 3: rayOf(.5, .84), 4: rayOf(.5, .545), 5: rayOf(.5, .296)};
    let place, tall, p = 0, clock = 0, aimed = 0;

    function layout() {
      const {W, H} = view, short = H < 520;
      tall = H > W * 1.1;
      const wide = tall ? W * 1.9 : Math.max(W, H * 16 / 9) * 1.16, full = {w: wide, x: tall ? W / 2 : W * .58, y: tall ? H * .36 : H / 2};
      const small = {w: tall ? Math.min(W * .88, H * .5) : short ? W * .27 : clamp(W * .35, 260, 640)};
      small.x = tall ? W / 2 : W * (short ? .95 : .93) - small.w / 2;
      small.y = tall ? H * (H < 620 ? .33 : .4) + small.w * 9 / 32 : H * (short ? .5 : .43);
      place = {full, small, model: tall ? {x: W * .47, y: H * .2, scale: W * .0185}
        : short ? {x: W * .49, y: small.y, scale: W * .0069} : {x: W * .305, y: small.y, scale: W * .0109}};
      frame.style.width = small.w + 'px';
      bench.style.setProperty('--told', small.y + small.w * 9 / 32 + 22 + 'px');
    }
    function read() {
      const box = scene.getBoundingClientRect();
      let d = clamp(-box.top / (box.height - view.H)) * total, i = 0;
      while (i < end && d > lengths[i]) d -= lengths[i++];
      return i === end ? i : i + d / lengths[i];
    }
    function pose() {
      const i = Math.min(end - 1, Math.floor(p)), f = p - i, t = ease(.12, .88, f), a = poses[i], b = poses[i + 1], s = {}, {model, full} = place;
      for (const k in film) s[k] = mix(a[k], b[k], t);
      if (i) return Object.assign(s, model, {scale: model.scale * mix(zoom[i], zoom[i + 1], t)});
      // The picture becomes the model. Straighten the light first, then move the camera.
      const move = ease(.16, .95, f);
      s.bend = 1 - ease(.2, .78, f); s.roll = mix(a.roll, 0, move); s.gain = mix(a.gain, b.gain, ease(.3, .8, f));
      s.el = mix(a.el, b.el, ease(.3, 1, f)); s.az = mix(a.az, b.az, ease(.36, 1, f)); s.sx = a.sx * (1 - move); s.sy = a.sy * (1 - move);
      s.x = mix(full.x, model.x, move); s.y = mix(full.y, model.y, move);
      s.scale = Math.exp(mix(Math.log(full.w * 9 / 16 / span), Math.log(model.scale), move));
      return s;
    }
    view.run((now, seconds) => {
      const {W, H} = view;
      if (place?.W !== W || place?.H !== H) { layout(); place.W = W; place.H = H; }
      const goal = still.matches ? Math.round(read()) : read();
      p = still.matches || !aimed ? goal : p + (goal - p) * (1 - Math.exp(-seconds * 9)); aimed = 1;
      if (Math.abs(goal - p) < .0005) p = goal;
      if (p > .1 && !still.matches) clock += seconds * 5;
      const now_ = Math.round(p);
      steps.forEach((el, i) => { el.classList.toggle('on', i === now_); el.classList.toggle('past', i < now_); });
      ticks.forEach((el, i) => el.style.setProperty('--on', clamp(p - i + 1) * 100 + '%'));

      const {full, small} = place, opening = p < .3, back = ease(.5, .9, p), rect = opening ? full : small;
      const k = (opening ? full.w : small.w * mix(.94, 1, back)) / small.w;
      frame.style.transform = `translate(${rect.x - k * small.w / 2}px, ${rect.y - k * small.w * 9 / 32}px) scale(${k})`;
      frame.style.opacity = opening ? 1 - ease(.02, .16, p) : back;
      frame.style.setProperty('--soft', opening ? '22%' : '0%'); frame.style.setProperty('--framed', opening ? 0 : 1);
      frame.style.setProperty('--dim', 1 - .72 * ease(1.4, 1.8, p));

      view.aim(pose()); view.paint(clock);
      for (const i in rays) {
        const n = +i, reveal = ease(n - .62, n - .05, p), gone = ease(n + .1, n + .5, p), ray = rays[i];
        const arrive = ease(.93, 1, reveal) * (1 - gone);
        lit[n - 2].style.opacity = arrive;
        if (!reveal) continue;
        const line = view.thread(ray, tall ? null : small);
        view.stroke(line, {reveal, strength: mix(1, n < 4 ? .22 * (1 - ease(4.1, 4.5, p)) : 0, gone), clock: gone < .5 ? clock : -1});
        view.spark(line[0][0], line[0][1], tall ? 22 : 34, .9 * ease(0, .15, reveal) * (1 - gone));
        view.spark(small.x + (ray.from[0] - .5) * small.w, small.y + (ray.from[1] - .5) * small.w * 9 / 16, tall ? 13 : 22, .8 * arrive);
      }
      for (const el of labels) {
        const [x, y] = view.project(el.dataset.at.split(' ').map(Number));
        view.label(el, x, y, ease(1.5, 1.95, p) * (1 - ease(4.3, 4.7, p)));
      }
      return !still.matches || p !== goal;
    });
    scene.classList.add('ready');
  }

  // ---- the panel: visitors move the light ----
  {
    const lab = get('lab'), picture = get('picture'), probe = get('probe'), result = get('result');
    const room = lab.querySelector('.room'), labels = [...lab.querySelectorAll('.label')], view = new View(lab);
    const ring = [.5, .511];                               // the center of the hole in the picture
    let spot, ray, clock = 0, tour = 0, demo = false, hover = false, held = null, turning = null, trail = [];
    let turn = {az: 0, el: 0, toAz: 0, toEl: 0};

    const describe = ({kind, gap, far, under}) =>
      kind === 'hole' ? ['The shadow', 'No light comes from here. The path ends in the black hole.'] :
      kind === 'stars' ? ['The stars', 'This light came from distant stars. Gravity bent its path.'] :
      gap ? ['The thin ring', 'This light went around the black hole before it escaped.'] :
      !far ? ['The near side of the disk', 'This light took a short path to the camera.'] :
      under ? ['The far side of the disk', 'Gravity bent this light under the black hole.'] :
      ['The far side of the disk', 'Gravity bent this light over the black hole.'];

    function move(x, y) {
      spot = [clamp(x), clamp(y)]; ray = rayOf(...spot);
      probe.style.left = spot[0] * 100 + '%'; probe.style.top = spot[1] * 100 + '%';
      const [title, text] = describe(ray);
      if (result.lastChild?.textContent !== text) result.replaceChildren(Object.assign(document.createElement('strong'), {textContent: title}), text);
    }
    // The visitor takes over. The light stops moving on its own.
    function take(x, y) { lab.classList.add('used'); result.ariaLive = 'polite'; demo = false; move(x, y); view.wake(); }

    // The thin ring is about one pixel wide. Near it, the light slows down, so people can find it.
    function ringAt(cos, sin, box) {                       // distance from the center, in pixels
      const kind = n => traceLight(ring[0] + cos * n / box.width, ring[1] + sin * n / box.height);
      let a = .1 * box.width, b = .2 * box.width;
      for (let i = 0; i < 14; i++) { const c = (a + b) / 2; if (kind(c).kind === 'hole') a = c; else b = c; }
      for (let n = b; n < b + 4; n += .1) { const hit = kind(n); if (hit.gap === 1 && hit.kind === 'gas') return n + .1; }
      return 0;
    }
    function pointAt(event, press) {
      const box = picture.getBoundingClientRect();
      let x = event.clientX + (held?.dx || 0) - box.left, y = event.clientY + (held?.dy || 0) - box.top;
      const dx = x - ring[0] * box.width, dy = y - ring[1] * box.height, n = Math.hypot(dx, dy) || 1, pull = 7;
      const near = Math.abs(n / box.width - .145) < .04 && ringAt(dx / n, dy / n, box), off = n - near;
      if (near && Math.abs(off) < pull) { const m = near + (press && Math.abs(off) < 5 ? 0 : off ** 3 / pull ** 2); x += dx / n * (m - n); y += dy / n * (m - n); }
      take(x / box.width, y / box.height);
    }
    picture.onpointerdown = event => {
      if (event.button) return;
      const mouse = event.pointerType === 'mouse', box = probe.getBoundingClientRect();
      // A finger, or a press on the label, keeps its distance. A mouse puts the light under the pointer.
      const grip = mouse ? event.target.closest('#probe span') : probe.contains(event.target);
      held = {id: event.pointerId, x: event.clientX, y: event.clientY, free: grip || mouse};
      if (grip) { held.dx = box.x + box.width / 2 - event.clientX; held.dy = box.y + box.height / 2 - event.clientY; take(...spot); }
      if (!held.free) return;                              // a finger can still scroll the page
      picture.setPointerCapture(event.pointerId); lab.classList.add('held');
      if (!grip) pointAt(event, true);
    };
    picture.onpointermove = event => {
      if (event.pointerId !== held?.id) return;
      const x = Math.abs(event.clientX - held.x), y = Math.abs(event.clientY - held.y);
      if (x > 8 && x > 1.5 * y) held.free = true;
      if (held.free) pointAt(event);
    };
    picture.onpointerup = event => {
      if (held && !held.free) pointAt(event, true);              // a tap
      picture.onpointercancel();
    };
    picture.onpointercancel = () => { held = null; lab.classList.remove('held'); };
    picture.onpointerenter = event => { hover = event.pointerType === 'mouse'; };
    picture.onpointerleave = () => { hover = false; };
    probe.onkeydown = event => {
      const d = event.shiftKey ? .002 : .012, by = {ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d]}[event.key];
      if (!by) return;
      event.preventDefault(); take(spot[0] + by[0], spot[1] + by[1]);
    };

    room.onpointerdown = event => {
      if (event.button) return;
      turning = {id: event.pointerId, x: event.clientX, y: event.clientY, az: turn.toAz, el: turn.toEl};
      room.setPointerCapture(event.pointerId); lab.classList.add('turning');
    };
    room.onpointermove = event => {
      if (event.pointerId !== turning?.id) return;
      turn.toAz = turning.az - (event.clientX - turning.x) * .006;
      if (event.pointerType === 'mouse') turn.toEl = clamp(turning.el + (event.clientY - turning.y) * .005, -60 * rad, 68 * rad);
      trail = []; view.wake();
    };
    room.onpointerup = room.onpointercancel = () => { turning = null; lab.classList.remove('turning'); };

    view.run((now, seconds) => {
      const {W} = view, flow = 1 - Math.exp(-seconds * 12), tall = room.offsetWidth > W * .8;
      turn.az += (turn.toAz - turn.az) * flow; turn.el += (turn.toEl - turn.el) * flow;
      if (!still.matches) clock += seconds * 5;
      if (demo && !hover && !still.matches) {              // show how it works: circle over both arcs
        tour += seconds / 9 * 2 * Math.PI;
        move(ring[0] + .185 * Math.sin(tour), ring[1] - .335 * Math.cos(tour));
      }
      const side_ = picture.parentElement, w = picture.offsetWidth;
      const rect = {w, x: side_.offsetLeft + picture.offsetLeft + w / 2, y: side_.offsetTop + picture.offsetTop + w * 9 / 32};
      const scale = room.offsetWidth / (tall ? 46 : 42.5);
      view.aim({...side, az: -80 * rad + turn.az, el: 16 * rad + turn.el, gain: .24, stars: 5, scale,
        x: room.offsetLeft + room.offsetWidth * .48, y: tall ? room.offsetTop + room.offsetHeight * .52 : rect.y + .011 * w * 9 / 16});
      view.paint(clock);

      const level = Math.abs(turn.az) < .5 && Math.abs(turn.el) < .6, line = view.thread(ray, tall || !level ? null : rect);
      const before = trail.at(-1);
      if (!before || before.ray !== ray && now - before.now > 80) trail.push({ray, line, now});
      trail = trail.filter(t => now - t.now < 1100 || t === trail.at(-1)).slice(-12);
      if (!still.matches) for (const t of trail) if (t.ray !== ray) view.trace(t.line, .2 * (1 - clamp((now - t.now) / 1100)));
      view.stroke(line, {clock: still.matches || ray.kind === 'hole' ? -1 : clock});
      if (ray.kind === 'gas') view.spark(line[0][0], line[0][1], tall ? 22 : 32, .9);
      for (const el of labels) view.label(el, ...view.project(el.dataset.at.split(' ').map(Number)), 1);
      return !still.matches || Math.abs(turn.toAz - turn.az) + Math.abs(turn.toEl - turn.el) > .001;
    });
    move(.5, .17);
    new IntersectionObserver(([entry]) => { demo = entry.isIntersecting && !lab.classList.contains('used'); }, {threshold: .5}).observe(picture);
    lab.classList.add('ready');
  }
}
