'use strict';

const el = id => document.getElementById(id);
const stage = el('stage'), hd = el('film'), views = el('views'), score = el('score');
const uhd = el('uhd'), quality = el('quality');
let film = hd, pendingFilm = null, resumeAfterSwitch = false;
const timeline = el('timeline'), angle = el('angle'), orbit = el('orbit');
const sound = el('sound'), fullscreen = el('screen'), play = el('play');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));
let exploring = false, audible = false, drag = null;
let onScreen = true, resumeInView = false;
let idleTimer, messageTimer;

function wake() {
  orbit.classList.remove('idle');
  clearTimeout(idleTimer);
  if (!reduce.matches && !exploring && !film.paused) {
    idleTimer = setTimeout(() => {
      orbit.classList.add('idle');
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
  if (!audible || document.hidden || !onScreen || (!exploring && film.paused)) {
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
  if (!onScreen || document.hidden) { resumeInView = true; return; }
  resumeInView = false;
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

// Each of the 221 views is the same instant. Match the Blender camera in
// scene.py and views.py before changing from moving gas to that instant.
const level = 79;
const baseElevation = 2.8 + 1.49 * Math.sin(.24);
function filmView() {
  const phase = Math.PI * film.currentTime / 6;
  return 100 + Math.round((2.8 + 1.49 * Math.sin(phase + .24) - baseElevation) / .15);
}
function alignView(backwards) {
  if (reduce.matches) return;
  const phase = Math.PI * film.currentTime / 6;
  const offset = (anchor - 100) * .15;
  const distance = 183 - 13.6 * Math.cos(phase - .84);
  const scale = (183 - 13.6 * Math.cos(.84) + .102 * offset * offset) / distance;
  const tilt = 2.65 * (Math.cos(.45) - Math.cos(phase + .45)) - .17 * offset;
  const match = 'rotate(' + tilt + 'deg) scale(' + scale + ')';
  views.animate({transform: backwards ? ['none', match] : [match, 'none']}, {
    duration: 250, easing: 'ease-in-out'
  });
}

const home = {x: 0, y: 0, roll: 0};
const pose = {...home, view: 100}, target = {...pose};
let moving = false, lastTime = 0;
let anchor = 100, requested = -1, returning = false;
let loadTimer, exitTimer;
function move(values) {
  Object.assign(target, values);
  if (!moving) {
    moving = true;
    lastTime = performance.now();
    requestAnimationFrame(update);
  }
}
function update(now) {
  const mix = reduce.matches ? 1 : 1 - Math.exp(-Math.max(1, now - lastTime) / 54);
  lastTime = now;
  moving = false;
  for (const key in pose) {
    const delta = target[key] - pose[key];
    if (Math.abs(delta) < .003) pose[key] = target[key];
    else { pose[key] += delta * mix; moving = true; }
  }
  const {x, y, roll} = pose;
  const zoom = 1 + Math.abs(roll) * .009;
  el('lens').style.transform = 'translate(' + (x-50) + '%, ' + (y-50) + '%) rotate(' + roll + 'deg) scale(' + zoom + ')';
  el('sky').style.transform = 'translate(' + (x*.32-50) + '%, ' + (y*.32-50) + '%) rotate(' + roll*.45 + 'deg)';
  seekView();
  if (moving) requestAnimationFrame(update);
}

// Keep only the latest camera input while a frame is being decoded.
function seekView() {
  if (!exploring || !views.readyState || views.seeking) return;
  if (requested === -1) anchor = filmView();
  const frame = stage.classList.contains('ready') ? Math.round(pose.view) : anchor;
  if (frame === requested) return;
  requested = frame;
  views.currentTime = (frame + .4) / 30;
}
views.onloadedmetadata = seekView;
views.onseeked = () => {
  if (!exploring || requested < 0) return;
  if (!stage.classList.contains('ready')) {
    clearTimeout(loadTimer);
    tell('');
    film.pause();
    pose.view = anchor;
    alignView(false);
    stage.classList.add('ready');
    move(home);
  }
  const degrees = baseElevation + (requested - 100) * .15;
  const value = (degrees > .05 ? '+' : '') + degrees.toFixed(1) + '°';
  el('degrees').textContent = value;
  angle.setAttribute('aria-valuetext', value);
  progress(angle, requested);
  el('moment').textContent = requested === level ? 'Level with the disk' : 'One frozen moment';
  if (returning && requested === anchor) return finishExit();
  seekView();
};
function cameraError() {
  if (!exploring) return;
  finishExit();
  tell('Camera views could not load. You can still watch the film.');
}
views.onerror = cameraError;

function enter(initial) {
  if (exploring) return;
  if (pendingFilm) quality.click();
  exploring = true;
  requested = -1;
  anchor = filmView();
  pose.view = anchor;
  move({view: initial ?? anchor});
  quality.hidden = el('playback').hidden = el('explore').hidden = true;
  el('camera').hidden = el('back').hidden = el('moment').hidden = false;
  el('moment').textContent = 'Preparing camera…';
  loadTimer = setTimeout(cameraError, 15000);
  if (views.readyState && !views.error) seekView();
  else {
    const connection = navigator.connection;
    const small = connection?.saveData || ['slow-2g','2g','3g'].includes(connection?.effectiveType)
      || matchMedia('(max-width: 760px) and (pointer: coarse)').matches;
    views.src = small ? 'media/views-small.mp4' : 'media/views.mp4';
    views.preload = 'auto';
    views.load();
  }
  wake();
}
function leave() {
  if (!exploring || returning) return;
  if (!stage.classList.contains('ready') || requested === anchor && !views.seeking) return finishExit();
  returning = true;
  move({...home, view: anchor});
  exitTimer = setTimeout(finishExit, 440);
}
function finishExit() {
  clearTimeout(exitTimer);
  clearTimeout(loadTimer);
  if (stage.classList.contains('ready')) alignView(true);
  exploring = returning = false;
  drag = null;
  stage.classList.remove('ready');
  quality.hidden = el('playback').hidden = el('explore').hidden = false;
  el('camera').hidden = el('back').hidden = el('moment').hidden = true;
  move(home);
  tell('');
  start();
}
el('explore').onclick = () => enter(level);
el('back').onclick = leave;
el('reset').onclick = () => move({...home, view: 100});
angle.oninput = () => move({view: Number(angle.value)});

stage.onpointerdown = event => {
  if (!event.isPrimary || event.button !== 0 || returning) return;
  const touch = event.pointerType === 'touch';
  if (touch && (event.clientX < 20 || event.clientX > stage.clientWidth - 20)) return;
  stage.setPointerCapture(event.pointerId);
  drag = {touch, active: false, view: exploring ? target.view : filmView(),
          x: event.clientX, y: event.clientY};
};
stage.onpointermove = event => {
  if (!event.isPrimary || returning) return;
  const width = stage.clientWidth, height = stage.clientHeight;
  if (drag) {
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.active) {
      // Vertical touch gestures belong to native page scrolling.
      if (drag.touch && Math.abs(dy) >= 10 && Math.abs(dy) >= Math.abs(dx)) { drag = null; return; }
      if (drag.touch ? Math.abs(dx) < 10 : Math.abs(dy) < 5) return;
      drag.active = true;
      enter();
    }
    const delta = drag.touch ? 120 * dx / width : -180 * dy / height;
    const view = clamp(drag.view + delta, 0, 220);
    move({view: Math.abs(view - level) < 1.6 ? level : view});
    if (!stage.classList.contains('ready') && !reduce.matches) {
      move({x: clamp(3 * dx / width,-1.5,1.5), y: clamp(3 * dy / height,-1.5,1.5)});
    }
  } else if (event.pointerType === 'mouse' && !reduce.matches && !exploring) {
    const x = event.clientX / width - .5;
    const y = (event.clientY - stage.getBoundingClientRect().top) / height - .5;
    move({roll: 6*x, x: 3*x, y: 3*y});
  }
};
stage.onlostpointercapture = stage.onpointercancel = () => { drag = null; };
stage.onpointerleave = () => { if (!exploring && !drag) move(home); };

const still = document.querySelector('.still');
const features = document.querySelectorAll('.features button');
for (const feature of features) {
  feature.onclick = () => {
    still.dataset.part = feature.dataset.part;
    for (const button of features) button.setAttribute('aria-pressed', String(button === feature));
  };
}
el('compare').onclick = function () {
  const on = still.classList.toggle('boosted');
  this.setAttribute('aria-checked', String(on));
  el('explanation').textContent = on
    ? 'The approaching gas now looks brighter. The paths of light and the camera position stayed the same.'
    : 'Gas on the left moves toward you and looks brighter. I softened this effect in the film. Turn it on to see the difference.';
};

fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await orbit.requestFullscreen();
  } catch { tell('Fullscreen is unavailable in this browser.'); }
};
document.onfullscreenchange = () => {
  wake();
  const active = Boolean(document.fullscreenElement);
  fullscreen.setAttribute('aria-label', active ? 'Exit fullscreen' : 'Enter fullscreen');
  fullscreen.title = active ? 'Exit fullscreen (F)' : 'Fullscreen (F)';
  fullscreen.querySelector('path').setAttribute('d', active ?
    'M4 10h6V4m4 0v6h6M4 14h6v6m4 0v-6h6' : 'M4 10V4h6m4 0h6v6M4 14v6h6m4 0h6v-6');
};
document.onkeydown = event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.target.closest('#story')) return;
  if (!document.fullscreenElement && orbit.getBoundingClientRect().bottom < innerHeight * .65) return;
  const key = event.key.toLowerCase();
  if (key === ' ' && event.target.closest('button, input, a')) return;
  if (key === ' ') exploring ? leave() : play.click();
  else if (key === 'm') sound.click();
  else if (key === 'e') exploring ? leave() : el('explore').click();
  else if (key === 'f' && !fullscreen.hidden) fullscreen.click();
  else if (key === 'r' && exploring) el('reset').click();
  else if (key === 'escape' && exploring) leave();
  else if (key.startsWith('arrow') && event.target.tagName !== 'INPUT') {
    enter();
    const step = key === 'arrowup' || key === 'arrowright' ? 1 : -1;
    move({view: clamp(target.view + step * 5, 0, 220)});
  } else return;
  event.preventDefault();
};
for (const name of ['pointerdown', 'pointermove', 'keydown', 'focusin']) {
  orbit.addEventListener(name, wake, {passive: true});
}
function visibility() {
  if (!onScreen || document.hidden) {
    if (!film.paused) { resumeInView = true; film.pause(); }
  } else if (resumeInView && !stage.classList.contains('ready') && !pendingFilm) start();
  syncSound();
}
new IntersectionObserver(([entry]) => {
  onScreen = entry.intersectionRatio >= .12;
  visibility();
}, {threshold: .12}).observe(orbit);
document.onvisibilitychange = visibility;
reduce.onchange = () => {
  if (reduce.matches) {
    resumeInView = false;
    film.pause();
    move(home);
    wake();
  }
};
if (!reduce.matches) start();
