/* Builds the static files search engines and chat apps read, because they do not run
   the archive's JavaScript: the head of index.html, one page per project, sitemap and robots. */
import {live} from './config.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const START = '<!--seo-->', END = '<!--/seo-->';
const clip = (value, length) => value.length > length ? value.slice(0, length - 1).trimEnd() + '…' : value;

export const seriesPath = id => '/series/' + encodeURIComponent(id) + '/';

function head({title, description, url, image, noindex, schema}) {
  const lines = [
    `<meta name="description" content="${esc(description)}">`,
    `<title>${esc(title)}</title>`,
    `<link rel="canonical" href="${esc(url)}">`,
    noindex ? '<meta name="robots" content="noindex">' : '',
    '<meta property="og:type" content="website">',
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    image ? `<meta property="og:image" content="${esc(live + image.full)}">` : '',
    image ? `<meta property="og:image:width" content="${image.width}">` : '',
    image ? `<meta property="og:image:height" content="${image.height}">` : '',
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
    schema ? `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g,'\\u003c')}</script>` : '',
  ];
  return START + '\n' + lines.filter(Boolean).join('\n') + '\n' + END;
}

export function hasSeoBlock(template) {
  return template.includes(START) && template.includes(END);
}

function replaceHead(template, block) {
  return template.slice(0, template.indexOf(START)) + block + template.slice(template.indexOf(END) + END.length);
}

/* state is the public (already filtered) archive. existing lists the folders now under /series. */
export function seoFiles(state, template, existing) {
  if (!hasSeoBlock(template)) return [];
  const allPhotos = [...state.photos, ...state.projects.flatMap(project => project.photos)];
  const chosen = allPhotos.find(photo => photo.id === state.seo.image) ?? state.photos[0];
  const description = state.seo.description.trim() || `${state.brand} — ${state.intro}`.trim();
  const c = state.contact;
  const schema = {
    '@context':'https://schema.org', '@type':'ProfessionalService', name:state.brand, url:live + '/',
    description, ...(chosen && {image:live + chosen.full}), ...(c.phone && {telephone:c.phone}), email:c.email,
    ...(c.address && {address:{'@type':'PostalAddress', streetAddress:c.address, addressCountry:'KR'}}),
    sameAs:[c.instagram],
  };
  const files = [{path:'index.html', content:replaceHead(template, head({
    title:`${state.brand} — ${state.title}`, description, url:live + '/', image:chosen, schema,
  }))}];

  const current = new Set();
  for (const project of state.projects) {
    current.add(project.id);
    const cover = project.photos.find(photo => photo.id === project.cover) ?? project.photos[0] ?? chosen;
    const page = replaceHead(template, head({
      title:`${project.title} — ${state.brand}`,
      description:clip((project.description || description).replace(/\s+/g, ' ').trim(), 160),
      url:live + seriesPath(project.id), image:cover, noindex:project.unlisted,
    })).replace('<html lang="ko">', `<html lang="ko" data-series="${esc(project.id)}">`);
    files.push({path:'series/' + project.id + '/index.html', content:page});
  }
  for (const folder of existing) {
    if (folder.type === 'dir' && !current.has(folder.name)) files.push({path:'series/' + folder.name + '/index.html', remove:true});
  }

  const today = new Date().toISOString().slice(0, 10);
  const urls = [live + '/', ...state.projects.filter(project => !project.unlisted).map(project => live + seriesPath(project.id))];
  files.push({path:'sitemap.xml', content:'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + urls.map(url => `  <url><loc>${esc(url)}</loc><lastmod>${today}</lastmod></url>`).join('\n') + '\n</urlset>\n'});
  files.push({path:'robots.txt', content:`User-agent: *\nDisallow: /admin/\nDisallow: /client/\nSitemap: ${live}/sitemap.xml\n`});
  return files;
}
