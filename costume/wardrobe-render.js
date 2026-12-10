/* Renders the wardrobe guide from costume/wardrobe.json.
   Used by the admin to rebuild costume/index.html on save, by its live preview,
   and by tools that rebuild the page. Returns the HTML that sits between
   <!--wardrobe--> and <!--/wardrobe--> in costume/index.html. */

export const START = '<!--wardrobe-->';
export const END = '<!--/wardrobe-->';

const esc = value => String(value ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const pad = n => String(n).padStart(2, '0');
const safeColor = value => /^#[0-9a-f]{6}$/i.test(value) ? value : '#e6e3dc';
const safeFocus = value => /^\d{1,3}% \d{1,3}%$/.test(value ?? '') ? value : '50% 35%';
const safeUrl = value => /^https?:\/\//.test(value ?? '') ? value : '';
const looksIn = category => category.groups.reduce((sum, group) => sum + group.items.length, 0);

export const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);

function credit(item) {
  const c = item.credit;
  if (!c || !c.text) return '<p class="credit">Photo — YOOGEEONE</p>';
  const link = (text, url) => safeUrl(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text);
  if (c.license) {
    return `<p class="credit">Photo — ${link(c.text, c.url)} · ${link(c.license, c.licenseUrl)}${c.note ? ` <span>· ${esc(c.note)}</span>` : ''}</p>`;
  }
  return `<p class="credit">${link(c.text, c.url)}${c.note ? ` <span>· ${esc(c.note)}</span>` : ''}</p>`;
}

function look(item, n, photoUrl) {
  const colors = (item.colors?.length ? item.colors : ['#e6e3dc']).map(safeColor);
  const visual = item.photo
    ? `<button class="photo" type="button" aria-label="${pad(n)} ${esc(item.name)} 사진 확대"><img src="${esc(photoUrl(item.photo))}" alt="${esc(item.name)} 촬영 예시" loading="lazy" style="object-position:${safeFocus(item.focus)}"></button>`
    : `<span class="swatch" aria-hidden="true">${colors.map(c => `<i style="background:${c}"></i>`).join('')}</span><span class="pending">예시 사진 준비 중</span>`;
  return `<article class="look"><figure>${visual}<span class="look-n">${pad(n)}</span></figure>`
    + `<div class="copy"><small>${esc(item.label)}</small><h3>${esc(item.name)}</h3><p>${esc(item.text)}</p>${item.photo ? credit(item) : ''}</div></article>`;
}

function category(cat, index, photoUrl, unit) {
  let n = 0;
  const groups = cat.groups.map(group => {
    const cards = group.items.map(item => look(item, ++n, photoUrl)).join('');
    if (!group.title && !group.desc) return `<div class="looks">${cards}</div>`;
    return `<div class="sub"><p class="sub-head"><span>${pad(cat.groups.indexOf(group) + 1)}</span><b>${esc(group.title)}</b> ${esc(group.desc)}</p><div class="looks">${cards}</div></div>`;
  }).join('');
  const keys = cat.keys.length ? `<dl class="keys">${cat.keys.map(k => `<div><dt>${esc(k.label)}</dt><dd>${esc(k.text)}</dd></div>`).join('')}</dl>` : '';
  const notes = [
    cat.avoid.length ? `<div><h3>피하세요</h3><ul>${cat.avoid.map(a => `<li>${esc(a)}</li>`).join('')}</ul></div>` : '',
    cat.tip ? `<div><h3>${esc(cat.tipTitle || '현장 팁')}</h3><p>${esc(cat.tip)}</p></div>` : '',
  ].join('');
  return `<section class="cat" id="${esc(cat.id)}" data-cat="${esc(cat.id)}"><header class="cat-head">`
    + `<p class="cat-meta"><span>${pad(index)}</span><span>${esc(cat.en)}</span><span>${looksIn(cat)} ${unit}</span></p>`
    + `<h2>${esc(cat.name)}</h2><p class="lead">${esc(cat.lead)}</p>${keys}</header>${groups}`
    + (notes ? `<div class="notes">${notes}</div>` : '') + '</section>';
}

export function renderWardrobe(data, photoUrl = path => path) {
  const cats = data.categories;
  const total = cats.reduce((sum, cat) => sum + looksIn(cat), 0);
  const filters = `<a href="#all" data-filter="all" aria-current="true">All <span>(${total})</span></a>`
    + cats.map(cat => `<a href="#${esc(cat.id)}" data-filter="${esc(cat.id)}">${esc(cat.name)} <span>(${looksIn(cat)})</span></a>`).join('');
  const tiles = cats.map((cat, i) => `<a class="tile" href="#${esc(cat.id)}" data-filter="${esc(cat.id)}"><span>${pad(i + 1)} — ${esc(cat.en)}</span><b>${esc(cat.name)}</b><em>${looksIn(cat)} ${esc(data.unit || 'looks')} →</em></a>`).join('');
  const common = data.common.map(c => `<li><b>${esc(c.title)}</b>${esc(c.text)}</li>`).join('');
  const commonTitle = esc(data.commonTitle || '모든 촬영 공통');
  return `\n<div class="meta-row"><span>${esc(data.kicker || 'Wardrobe Guide — Sunset Blvd. Studio')}</span><span>Seoul, KR</span>`
    + `<span>${total} ${esc(data.unit || 'looks')}</span><span>${esc(data.note || '촬영 전 의상 준비')}</span></div>\n`
    + `<h1>${esc(data.title || 'Wardrobe')}</h1>\n<p class="intro">${esc(data.intro)}</p>\n`
    + `<nav class="filters" aria-label="촬영 종류">${filters}</nav>\n`
    + `<div class="overview" data-cat="all">\n<div class="tiles">${tiles}</div>\n`
    + `<section class="common"><h2>${commonTitle}</h2><ol>${common}</ol></section>\n</div>\n`
    + cats.map((cat, i) => category(cat, i + 1, photoUrl, esc(data.unit || 'looks'))).join('')
    + `\n<aside class="common common-foot"><h2>${commonTitle}</h2><ol>${common}</ol></aside>\n`;
}

/* Puts freshly rendered content into the page template. */
export function buildPage(template, data) {
  const start = template.indexOf(START), end = template.indexOf(END);
  if (start < 0 || end < start) throw Error('costume/index.html에 의상 가이드 표시가 없습니다.');
  return template.slice(0, start + START.length) + renderWardrobe(data) + template.slice(end);
}

/* Checks the data before saving; returns an error message or ''. */
export function wardrobeIssue(data) {
  if (!data || !Array.isArray(data.categories) || !Array.isArray(data.common)) return '의상 가이드 형식을 읽지 못했습니다.';
  const ids = new Set();
  for (const cat of data.categories) {
    if (!cat.name?.trim()) return '카테고리 이름을 입력해 주세요.';
    if (!/^[a-z0-9-]{1,30}$/.test(cat.id) || ids.has(cat.id) || cat.id === 'all') return `${cat.name}: 주소(영문)가 비었거나 겹칩니다.`;
    ids.add(cat.id);
    for (const group of cat.groups) for (const item of group.items) {
      if (!item.name?.trim()) return `${cat.name}: 이름이 빈 의상이 있습니다.`;
      if (item.photo && !/^\/(?:costume\/(?:looks|beauty)|poses\/photos)\/[a-zA-Z0-9_.-]+\.(?:webp|jpe?g|png)$/.test(item.photo)) return `${cat.name}: ${item.name} 사진 경로를 확인해 주세요.`;
    }
  }
  return '';
}
