// Shows one shoot type at a time (from the address #business, #actor …) and enlarges reference photos.
// In the admin's live preview, the page re-renders from draft data sent by the admin.
import {renderWardrobe} from './wardrobe-render.js?v=3';

const main = document.querySelector('main');

function show(scroll) {
  const filters = [...document.querySelectorAll('.filters a')];
  const ids = new Set(filters.map(link => link.dataset.filter));
  const id = ids.has(location.hash.slice(1)) ? location.hash.slice(1) : 'all';
  document.body.dataset.view = id === 'all' ? 'all' : 'one';
  for (const part of document.querySelectorAll('[data-cat]')) part.hidden = id !== 'all' && part.dataset.cat !== id;
  const overview = document.querySelector('.overview');
  if (overview) overview.hidden = id !== 'all';
  for (const link of filters) link.setAttribute('aria-current', String(link.dataset.filter === id));
  if (scroll) document.querySelector('h1')?.scrollIntoView({block:'start'});
  filters.find(link => link.dataset.filter === id)?.scrollIntoView({block:'nearest', inline:'center'});
}
addEventListener('hashchange', () => show(true));
show(false);

const box = document.querySelector('.lightbox');
document.addEventListener('click', event => {
  const button = event.target.closest('.photo');
  if (!button) return;
  const image = button.querySelector('img');
  box.querySelector('img').src = image.src;
  box.querySelector('img').alt = image.alt;
  box.querySelector('span').textContent = image.alt;
  box.showModal();
});
box.querySelector('button').addEventListener('click', () => box.close());
box.addEventListener('click', event => { if (event.target === box) box.close(); });

const preview = new URLSearchParams(location.search).has('preview') && window.parent !== window;
if (preview) addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== window.parent || event.data?.kind !== 'yoogeeone-wardrobe-preview') return;
  const {data, photos, focus} = event.data;
  main.innerHTML = renderWardrobe(data, path => photos?.[path] ?? path);
  if (focus !== undefined && location.hash.slice(1) !== focus) history.replaceState(null, '', focus ? '#' + focus : location.pathname + location.search);
  show(false);
});
