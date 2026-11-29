const gallery = document.querySelector('main');
const frames = [...gallery.querySelectorAll('.frame a')];
const spreads = [...gallery.querySelectorAll('.spread')];
const current = document.querySelector('.progress-current');
const progress = document.querySelector('.progress-bar');
const index = document.querySelector('.index');
const photoDialog = document.querySelector('.photo-dialog');
const contactDialog = document.querySelector('.contact-dialog');
const photoImage = photoDialog.querySelector('img');
const photoCount = photoDialog.querySelector('.photo-count');
const prev = photoDialog.querySelector('[data-prev]');
const next = photoDialog.querySelector('[data-next]');
const trail = [...document.querySelectorAll('[data-contact-open]')];
const format = (number) => String(number).padStart(2, '0');

function connectScrollCounter() {
  let scheduled = false;
  let previousSpread;
  const track = () => {
    scheduled = false;
    const cursor = window.innerHeight * 0.55;
    // Find the row crossing the reading line, without measuring every image per frame.
    let low = 0;
    let high = spreads.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (spreads[mid].getBoundingClientRect().bottom < cursor) low = mid + 1;
      else high = mid;
    }
    const spread = spreads[low];
    const cards = [...spread.querySelectorAll('.frame')];
    const visibleCards = cards.filter((card) => {
      const rect = card.getBoundingClientRect();
      return rect.top <= cursor && rect.bottom >= cursor;
    });
    const afterCursor = cards.find((card) => card.getBoundingClientRect().bottom >= cursor);
    const active = visibleCards.length ? visibleCards : [afterCursor ?? cards.at(-1)];
    const first = Number(active[0].dataset.number);
    const last = Number(active.at(-1).dataset.number);
    const range = first === last ? format(first) : format(first) + '–' + format(last);
    if (range === previousSpread) return;
    previousSpread = range;
    current.textContent = range;
    progress.style.setProperty('--progress', (last / frames.length) * 100 + '%');
  };
  const queue = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(track);
  };
  window.addEventListener('scroll', queue, {passive: true});
  window.addEventListener('resize', queue);
  window.addEventListener('pageshow', queue);
  track();
}

let activePhoto = 0;
let touchOrigin;

function setPhoto(position) {
  if (position < 0 || position >= frames.length) return;
  activePhoto = position;
  const link = frames[position];
  photoImage.src = link.href;
  photoImage.alt = link.querySelector('img').alt;
  photoCount.textContent = format(position + 1) + ' / ' + format(frames.length);
  prev.disabled = position === 0;
  next.disabled = position === frames.length - 1;
}

frames.forEach((link, position) => {
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (typeof photoDialog.showModal !== 'function') return;
    event.preventDefault();
    setPhoto(position);
    photoDialog.showModal();
  });
});
prev.addEventListener('click', () => setPhoto(activePhoto - 1));
next.addEventListener('click', () => setPhoto(activePhoto + 1));
photoDialog.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    setPhoto(activePhoto + (event.key === 'ArrowLeft' ? -1 : 1));
  }
});
photoDialog.querySelector('figure').addEventListener('touchstart', (event) => {
  if (event.touches.length === 1) {
    const finger = event.touches[0];
    touchOrigin = {x: finger.clientX, y: finger.clientY};
  } else {
    touchOrigin = undefined;
  }
}, {passive: true});
photoDialog.querySelector('figure').addEventListener('touchend', (event) => {
  if (!touchOrigin || event.touches.length) return;
  const finger = event.changedTouches[0];
  const horizontal = finger.clientX - touchOrigin.x;
  const vertical = finger.clientY - touchOrigin.y;
  touchOrigin = undefined;
  if (Math.abs(horizontal) >= 55 && Math.abs(horizontal) >= Math.abs(vertical) * 1.6) {
    setPhoto(activePhoto + (horizontal < 0 ? 1 : -1));
  }
}, {passive: true});
photoDialog.addEventListener('touchcancel', () => { touchOrigin = undefined; });
photoDialog.addEventListener('close', () => {
  photoImage.removeAttribute('src');
  touchOrigin = undefined;
});

for (const link of trail) {
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    if (typeof contactDialog.showModal !== 'function') return;
    event.preventDefault();
    contactDialog.showModal();
  });
}
contactDialog.addEventListener('click', (event) => {
  if (event.target !== contactDialog) return;
  const bounds = contactDialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right) contactDialog.close();
});
index.querySelectorAll('a').forEach((link) => {
  link.addEventListener('click', () => { index.open = false; });
});
document.addEventListener('click', (event) => {
  if (index.open && !index.contains(event.target)) index.open = false;
});
index.addEventListener('keydown', (event) => {
  if (index.open && event.key === 'Escape') {
    index.open = false;
    index.querySelector('summary').focus();
  }
});

connectScrollCounter();
