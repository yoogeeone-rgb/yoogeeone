/* Drag to reorder cards with a mouse, pen or finger.
   Mouse: press anywhere on a card (not a button or checkbox) and move.
   Touch: press and hold briefly, then move; a quick swipe still scrolls the page.
   While dragging, the other cards make room so the drop position is visible. */

const INTERACTIVE = 'button,input,select,textarea,label,a,summary';
const HOLD_MS = 260, MOVE_PX = 6, TOUCH_SLOP = 10, EDGE = 70;

export function attachSortable(root, {item, onMove, group = el => el.parentElement}) {
  let press = null, drag = null, holdTimer = 0, scrollFrame = 0, swallowClick = false;

  const siblings = el => [...el.parentElement.children].filter(child => child.matches(item) && group(child) === group(el));

  function begin(x, y) {
    const el = press.el;
    const box = el.getBoundingClientRect();
    const ghost = el.cloneNode(true);
    ghost.classList.add('drag-ghost');
    Object.assign(ghost.style, {width:box.width + 'px', height:box.height + 'px', left:box.left + 'px', top:box.top + 'px'});
    document.body.append(ghost);
    // Hide an open editor panel in the same grid while dragging, so only cards move.
    const extras = [...el.parentElement.children].filter(child => !child.matches(item));
    extras.forEach(child => child.classList.add('drag-hidden'));
    el.classList.add('is-dragging');
    document.body.classList.add('is-sorting');
    drag = {el, ghost, extras, dx:x - box.left, dy:y - box.top, from:siblings(el).indexOf(el), x, y};
    navigator.vibrate?.(8);
    tick();
  }

  function moveTo(x, y) {
    drag.x = x; drag.y = y;
    drag.ghost.style.left = x - drag.dx + 'px';
    drag.ghost.style.top = y - drag.dy + 'px';
    const under = document.elementFromPoint(x, y)?.closest(item);
    if (!under || under === drag.el || group(under) !== group(drag.el)) return;
    const box = under.getBoundingClientRect();
    const list = siblings(drag.el);
    const after = list.indexOf(under) > list.indexOf(drag.el);
    // Move past the hovered card once the pointer crosses its middle.
    const crossed = after ? (x > box.left + box.width / 2 || y > box.top + box.height * 0.75) : (x < box.left + box.width / 2 || y < box.top + box.height * 0.25);
    if (crossed) under.parentElement.insertBefore(drag.el, after ? under.nextSibling : under);
  }

  // Scroll the page when the pointer is near the top or bottom edge.
  function tick() {
    if (!drag) return;
    const speed = drag.y < EDGE ? -(EDGE - drag.y) / 3 : drag.y > innerHeight - EDGE ? (drag.y - (innerHeight - EDGE)) / 3 : 0;
    if (speed) { scrollBy(0, speed); moveTo(drag.x, drag.y); }
    scrollFrame = requestAnimationFrame(tick);
  }

  function finish(cancelled) {
    clearTimeout(holdTimer);
    press = null;
    if (!drag) return;
    cancelAnimationFrame(scrollFrame);
    const {el, ghost, extras, from} = drag;
    const to = siblings(el).indexOf(el);
    ghost.remove();
    extras.forEach(child => child.classList.remove('drag-hidden'));
    el.classList.remove('is-dragging');
    document.body.classList.remove('is-sorting');
    drag = null;
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 0);
    // Always report back: equal indexes mean "nothing moved, redraw to restore the original order".
    onMove(el, from, cancelled ? from : to);
  }

  root.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    const el = event.target.closest(item);
    if (!el || !root.contains(el) || event.target.closest(INTERACTIVE)) return;
    press = {el, x:event.clientX, y:event.clientY};
  });
  addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    if (press && !drag && Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_PX) {
      document.getSelection()?.removeAllRanges();
      begin(event.clientX, event.clientY);
    }
    if (drag) { event.preventDefault(); moveTo(event.clientX, event.clientY); }
  });
  addEventListener('pointerup', event => { if (event.pointerType !== 'touch') finish(false); });
  addEventListener('keydown', event => { if (drag && event.key === 'Escape') finish(true); });

  root.addEventListener('touchstart', event => {
    if (event.touches.length !== 1) return;
    const el = event.target.closest(item);
    if (!el || !root.contains(el) || event.target.closest(INTERACTIVE)) return;
    const touch = event.touches[0];
    press = {el, x:touch.clientX, y:touch.clientY};
    holdTimer = setTimeout(() => { if (press) begin(press.x, press.y); }, HOLD_MS);
  }, {passive:true});
  addEventListener('touchmove', event => {
    const touch = event.touches[0];
    if (press && !drag && Math.hypot(touch.clientX - press.x, touch.clientY - press.y) > TOUCH_SLOP) { clearTimeout(holdTimer); press = null; }
    if (drag) { event.preventDefault(); moveTo(touch.clientX, touch.clientY); }
  }, {passive:false});
  addEventListener('touchend', () => finish(false));
  addEventListener('touchcancel', () => finish(true));
  root.addEventListener('contextmenu', event => { if (drag || press) event.preventDefault(); });
  root.addEventListener('click', event => { if (swallowClick) { event.stopPropagation(); event.preventDefault(); } }, true);
  root.addEventListener('dragstart', event => { if (event.target.closest?.(item)) event.preventDefault(); });
}
