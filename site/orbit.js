'use strict';

const el = id => document.getElementById(id);
const orbit = el('orbit'), sky = el('sky'), score = el('score');
const hd = el('film'), uhd = el('uhd'), quality = el('quality');
const sound = el('sound'), fullscreen = el('screen'), hint = el('start-hint');
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let film = hd, pendingFilm = null, audible = false, onScreen = true;
let idleTimer, messageTimer;

// Use native scrolling. Only browsers without scroll timelines need this fallback.
if (!CSS.supports('(animation-timeline: scroll(root block)) and (animation-range: 0px 68svh)')) {
  const link = document.querySelector('.story-link');
  function reframe() {
    const y = reduce.matches || document.fullscreenElement ? 0 : Math.max(0, scrollY / orbit.clientHeight);
    const p = Math.min(1, y / .68);
    const scale = 1 - (1 - Number(getComputedStyle(sky).getPropertyValue('--zoom'))) * p;
    sky.style.transform = 'translate(-50%, -50%) translateY(' + (.34 * orbit.clientHeight * p) + 'px) scale(' + scale + ')';
    link.style.opacity = Math.max(0, Math.min(1, (.16 - y) / .14));
    link.style.visibility = y >= .16 ? 'hidden' : 'visible';
  }
  addEventListener('scroll', reframe, {passive: true});
  addEventListener('resize', reframe);
  document.addEventListener('fullscreenchange', reframe);
  reduce.addEventListener('change', reframe);
  reframe();
}

function wake() {
  clearTimeout(idleTimer);
  orbit.classList.remove('idle');
  if (document.fullscreenElement && !reduce.matches) {
    idleTimer = setTimeout(() => orbit.classList.add('idle'), 3200);
  }
}
function tell(text, delay = 2900) {
  clearTimeout(messageTimer);
  el('message').textContent = text;
  if (delay) messageTimer = setTimeout(() => tell('', 0), delay);
}
function syncSound() {
  if (!audible || document.hidden || !onScreen || (film.paused && !reduce.matches)) {
    score.pause();
    return;
  }
  const drift = Math.abs(film.currentTime - score.currentTime);
  if (!film.paused && Math.min(drift, 12 - drift) > .14) {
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
  sound.querySelector('.sound-label span').textContent = on ? 'on' : 'off';
  syncSound();
}
function visibility() {
  if (!onScreen || document.hidden || reduce.matches) {
    film.pause();
  } else if (film.paused && hint.hidden) {
    film.play().catch(error => {
      if (error.name === 'NotAllowedError') hint.hidden = false;
    });
  }
  syncSound();
}
hint.onclick = () => {
  hint.hidden = true;
  visibility();
};
for (const video of [hd, uhd]) {
  video.onplay = video.onpause = video.ontimeupdate = () => {
    if (video === film) syncSound();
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
  quality.setAttribute('aria-busy', 'true');
  quality.title = 'Cancel switch';
  tell(next === uhd ? 'Loading 4K…' : 'Loading 1080p…', 0);

  // Keep the current film moving until its replacement can take over.
  let attempts = 0;
  function align() {
    if (next !== pendingFilm) return;
    if (!attempts || Math.abs(next.currentTime - film.currentTime) > .14) {
      if (++attempts > 3) {
        endSwitch();
        tell('The new resolution could not keep up. Try again in a moment.');
        return;
      }
      next.onseeked = align;
      next.currentTime = film.currentTime;
      return;
    }
    const previous = film;
    film = next;
    film.hidden = false;
    previous.pause();
    previous.hidden = true;
    endSwitch();
    visibility();
    tell(film === uhd ? '4K' : '1080p', 1200);
  }
  if (next.readyState) align();
  else {
    next.onloadedmetadata = align;
    next.preload = 'auto';
    if (next === uhd) uhd.src = 'media/film-4k.mp4';
    next.load();
  }
}
quality.onclick = () => {
  if (pendingFilm) endSwitch();
  else switchFilm(film === hd ? uhd : hd);
};
uhd.onerror = () => {
  if (film === uhd && !pendingFilm) return switchFilm(hd);
  if (pendingFilm !== uhd) return;
  quality.click();
  tell('4K is unavailable. The film is still in 1080p.');
};
hd.lastElementChild.onerror = hd.onerror = () => tell('The film could not load. Reload the page to try again.', 0);
sound.onclick = () => {
  if (!hint.hidden) hint.click();
  setSound(!audible);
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
  if (key === 'm') sound.click();
  else if (key === 'f' && !fullscreen.hidden) fullscreen.click();
  else return;
  event.preventDefault();
};
for (const name of ['pointerdown', 'pointermove', 'keydown', 'focusin']) {
  orbit.addEventListener(name, () => { if (document.fullscreenElement) wake(); }, {passive: true});
}
new IntersectionObserver(([entry]) => {
  onScreen = entry.intersectionRatio >= .01;
  visibility();
}, {threshold: .01}).observe(orbit);
document.onvisibilitychange = visibility;
reduce.onchange = () => {
  hint.hidden = true;
  wake();
  visibility();
};
visibility();
