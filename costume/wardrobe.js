// Shows one shoot type at a time (from the address #business, #actor …) and enlarges reference photos.
const filters = [...document.querySelectorAll('.filters a')];
const parts = [...document.querySelectorAll('[data-cat]')];
const ids = new Set(filters.map(link => link.dataset.filter));

function show(scroll) {
  const id = ids.has(location.hash.slice(1)) ? location.hash.slice(1) : 'all';
  document.body.dataset.view = id === 'all' ? 'all' : 'one';
  for (const part of parts) part.hidden = id !== 'all' && part.dataset.cat !== id;
  document.querySelector('.overview').hidden = id !== 'all';
  for (const link of filters) link.setAttribute('aria-current', String(link.dataset.filter === id));
  if (scroll) document.querySelector('h1').scrollIntoView({block:'start'});
  const active = filters.find(link => link.dataset.filter === id);
  active?.scrollIntoView({block:'nearest', inline:'center'});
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
