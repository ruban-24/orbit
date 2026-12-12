'use strict';

const el = id => document.getElementById(id);
const stage = el('stage'), hd = el('film'), views = el('views'), score = el('score');
const uhd = el('uhd'), quality = el('quality');
let film = hd, pendingFilm = null, resumeAfterSwitch = false;
const timeline = el('timeline'), angle = el('angle'), notes = el('notes');
const sound = el('sound'), fullscreen = el('screen'), play = el('play');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
let exploring = false, audible = false, drag = null, following = false;
let idleTimer, messageTimer;

function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  if (!reduce.matches && !notes.open && ((!exploring && !film.paused) || document.fullscreenElement)) {
    idleTimer = setTimeout(() => {
      document.body.classList.add('idle');
      if (!exploring) move(home);
    }, 5500);
  }
}
function tell(text, delay = 2900) {
  clearTimeout(messageTimer);
  el('message').textContent = text;
  if (delay) messageTimer = setTimeout(() => tell('', 0), delay);
}
function progress(input, frame) {
  input.value = frame;
  input.style.setProperty('--progress', 100 * frame / input.max + '%');
}
function position() {
  const frame = Math.min(359, Math.floor(film.currentTime * 30));
  progress(timeline, frame);
  el('clock').textContent = '00:' + String(Math.floor(frame / 30)).padStart(2, '0');
  timeline.setAttribute('aria-valuetext', (frame / 30).toFixed(1) + ' seconds');
}
function syncSound() {
  if (!audible || document.hidden || notes.open || (!exploring && film.paused)) {
    score.pause();
    return;
  }
  const drift = Math.abs(film.currentTime - score.currentTime);
  if (!exploring && Math.min(drift, 12 - drift) > .14) {
    score.currentTime = film.currentTime;
  }
  if (score.paused) score.play().catch(error => {
    if (error.name === 'AbortError') return;
    setSound(false);
    tell('Sound is unavailable. Tap Sound to try again.');
  });
}
function setSound(on) {
  audible = on;
  sound.setAttribute('aria-pressed', String(on));
  sound.querySelector('span:last-child').textContent = on ? 'Sound on' : 'Sound off';
  syncSound();
}
function start() {
  film.play().catch(error => {
    if (error.name !== 'AbortError') tell('Press Play to start the film.');
  });
  syncSound();
}
function showPlayback() {
  play.classList.toggle('playing', !film.paused);
  play.setAttribute('aria-label', film.paused ? 'Play' : 'Pause');
  wake();
  syncSound();
}
for (const video of [hd, uhd]) {
  video.onplay = video.onpause = () => { if (video === film) showPlayback(); };
  if (video.requestVideoFrameCallback) {
    video.requestVideoFrameCallback(function tick() {
      if (video === film) position();
      video.requestVideoFrameCallback(tick);
    });
  }
  video.ontimeupdate = () => {
    if (video !== film) return;
    if (!video.requestVideoFrameCallback) position();
    syncSound();
  };
}
// Never attach a 4K source until the viewer asks for it.
function endSwitch() {
  pendingFilm.onseeked = pendingFilm.onloadedmetadata = null;
  pendingFilm = null;
  quality.removeAttribute('aria-busy');
  quality.setAttribute('aria-pressed', String(film === uhd));
  quality.title = film === uhd ? 'Switch to 1080p' : 'Switch to 4K';
  if (film === hd) {
    uhd.removeAttribute('src');
    uhd.load();
  }
  tell('');
}
function switchFilm(next) {
  pendingFilm = next;
  resumeAfterSwitch = !film.paused;
  film.pause();
  quality.setAttribute('aria-busy', 'true');
  quality.title = 'Cancel switch';
  tell(next === uhd ? 'Loading 4K…' : 'Loading 1080p…', 0);
  function seek() {
    next.onseeked = () => {
      film.hidden = true;
      film = next;
      film.hidden = false;
      endSwitch();
      position();
      if (resumeAfterSwitch) start();
      else showPlayback();
      tell(film === uhd ? '4K' : '1080p', 1200);
    };
    next.currentTime = film.currentTime;
  }
  if (next.readyState) seek();
  else {
    next.onloadedmetadata = seek;
    next.preload = 'auto';
    if (next === uhd) uhd.src = 'media/film-4k.mp4';
    next.load();
  }
}
quality.onclick = () => {
  if (!pendingFilm) return switchFilm(film === hd ? uhd : hd);
  endSwitch();
  if (resumeAfterSwitch) start();
};
uhd.onerror = () => {
  if (film === uhd && !pendingFilm) return switchFilm(hd);
  if (pendingFilm !== uhd) return;
  quality.click();
  tell('4K is unavailable. The film is still in 1080p.');
};
hd.onerror = () => tell('The film could not load. Reload the page to try again.', 0);
play.onclick = () => {
  if (pendingFilm) endSwitch();
  film.paused ? start() : film.pause();
};
timeline.oninput = () => {
  if (pendingFilm) quality.click();
  film.currentTime = (Number(timeline.value) + .1) / 30;
  position();
};
sound.onclick = () => setSound(!audible);

// Each frame in views.mp4 is a separate Blender camera position, all at one instant.
// Request only the most recent position if the decoder is still seeking.
let requested = -1;
function seekView() {
  if (!exploring || !views.readyState || views.seeking) return;
  const frame = Math.round(pose.view);
  if (frame === requested) return;
  requested = frame;
  views.currentTime = (frame + .4) / 30;
}
views.onloadedmetadata = seekView;
views.onseeked = () => {
  if (!exploring) return;
  if (!stage.classList.contains('ready')) {
    stage.classList.add('ready');
    tell('Drag up or down to tilt. Drag sideways to roll.');
  }
  const degrees = 3.1541769 + (requested - 100) * .15;
  const value = (degrees > .05 ? '+' : '') + degrees.toFixed(1) + '°';
  el('degrees').textContent = value;
  angle.setAttribute('aria-valuetext', value);
  progress(angle, requested);
  seekView();
};
views.onerror = () => {
  if (exploring) leave();
  tell('Camera views could not load. Reload the page to try again.');
};

// The second axis is a camera roll. A small overscan keeps the lens edges off screen.
const home = {view: 100, roll: 0, x: 0, y: 0};
const pose = {...home}, target = {...home};
let moving = false, lastTime = 0;
function move(values) {
  Object.assign(target, values);
  if (!moving) {
    moving = true;
    lastTime = performance.now();
    requestAnimationFrame(update);
  }
}
function update(now) {
  const mix = reduce.matches ? 1 : 1 - Math.exp(-Math.max(1, now - lastTime) / 82);
  lastTime = now;
  moving = false;
  for (const key in pose) {
    const delta = target[key] - pose[key];
    if (Math.abs(delta) < .003) pose[key] = target[key];
    else { pose[key] += delta * mix; moving = true; }
  }
  const {x, y, roll} = pose;
  const zoom = 1 + Math.abs(roll) * .006;
  el('lens').style.transform = 'translate(' + (x-50) + '%, ' + (y-50) + '%) rotate(' + roll + 'deg) scale(' + zoom + ')';
  el('sky').style.transform = 'translate(' + (x*.32-50) + '%, ' + (y*.32-50) + '%) rotate(' + roll + 'deg)';
  seekView();
  if (moving) requestAnimationFrame(update);
}
function enter(follow = false) {
  if (exploring) return;
  if (pendingFilm) endSwitch();
  exploring = true;
  following = follow;
  film.pause();
  quality.hidden = el('playback').hidden = el('explore').hidden = true;
  el('camera').hidden = el('back').hidden = false;
  requested = -1;
  move(home);
  tell('Loading camera views…', 0);
  if (views.readyState && !views.error) seekView();
  else { views.preload = 'auto'; views.load(); }
  syncSound();
  wake();
}
function leave() {
  exploring = following = false;
  stage.classList.remove('ready');
  quality.hidden = el('playback').hidden = el('explore').hidden = false;
  el('camera').hidden = el('back').hidden = true;
  move(home);
  tell('');
  start();
}
el('explore').onclick = () => enter(!reduce.matches);
el('back').onclick = leave;
el('reset').onclick = () => { following = false; move(home); };
angle.oninput = () => { following = false; move({view: Number(angle.value)}); };

stage.onpointerdown = event => {
  if (!event.isPrimary || event.button !== 0) return;
  stage.setPointerCapture(event.pointerId);
  drag = {view: target.view, roll: target.roll, x: event.clientX, y: event.clientY};
};
stage.onpointermove = event => {
  if (!event.isPrimary) return;
  const x = event.clientX / innerWidth - .5, y = event.clientY / innerHeight - .5;
  if (drag) {
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!exploring && Math.hypot(dx, dy) < 5) return;
    enter();
    following = false;
    move({view: clamp(drag.view - 315 * dy / innerHeight, 0, 220),
          roll: clamp(drag.roll + 34 * dx / innerWidth, -13, 13), x: 0, y: 0});
  } else if (event.pointerType === 'mouse' && !reduce.matches) {
    if (!exploring && !film.paused) move({roll: -4.5*x, x: -1.7*x, y: -3*y});
    if (following) move({view: clamp(100 - 290*y, 0, 220), roll: 22*x});
  }
};
stage.onlostpointercapture = () => { drag = null; };
stage.onpointerleave = () => { if (!exploring) move(home); };

el('about').onclick = () => { notes.showModal(); syncSound(); };
el('compare').onclick = function () {
  this.setAttribute('aria-checked', String(this.getAttribute('aria-checked') !== 'true'));
};
el('close').onclick = () => notes.close();
notes.onclose = () => { wake(); syncSound(); };
notes.onclick = event => {
  if (event.target !== notes || event.detail === 0) return;
  const rect = notes.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right ||
      event.clientY < rect.top || event.clientY > rect.bottom) notes.close();
};
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { tell('Fullscreen is unavailable in this browser.'); }
};
document.onfullscreenchange = () => {
  wake();
  const active = Boolean(document.fullscreenElement);
  fullscreen.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
  fullscreen.querySelector('path').setAttribute('d', active ?
    'M4 10h6V4m4 0v6h6M4 14h6v6m4 0v-6h6' : 'M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6');
};
document.onkeydown = event => {
  if (notes.open || event.ctrlKey || event.metaKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === ' ' && event.target.tagName === 'BUTTON') return;
  if (key === ' ') exploring ? leave() : play.click();
  else if (key === 'm') sound.click();
  else if (key === 'e') exploring ? leave() : el('explore').click();
  else if (key === 'f' && !fullscreen.hidden) fullscreen.click();
  else if (key === 'r' && exploring) el('reset').click();
  else if (key === 'escape' && exploring) leave();
  else if (key.startsWith('arrow') && event.target.tagName !== 'INPUT') {
    enter();
    following = false;
    const step = key === 'arrowup' || key === 'arrowright' ? 1 : -1;
    if (key === 'arrowup' || key === 'arrowdown') move({view: clamp(target.view + step * 5, 0, 220)});
    else move({roll: clamp(target.roll + step, -13, 13)});
  } else return;
  event.preventDefault();
};
for (const name of ['pointerdown', 'pointermove', 'keydown', 'focusin']) {
  document.addEventListener(name, wake, {passive: true});
}
document.onvisibilitychange = syncSound;
reduce.onchange = () => { if (reduce.matches) film.pause(); };
if (!reduce.matches) start();
