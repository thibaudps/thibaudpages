/* ============================================================
   SEO-PRERENDER.JS
   ------------------------------------------------------------
   Lancé automatiquement à chaque build Cloudflare (appelé à la
   fin de generate-sitemap.js). Rien à faire à la main.

   But : rendre le contenu du site lisible par les robots
   (Google, ChatGPT, Perplexity...) qui n'exécutent pas toujours
   le JavaScript. Le site visible par les humains ne change pas :
   le JS remplace ce contenu pré-rempli par exactement le même.

   Ce que ça fait :
   1. Une page par projet du CMS : /projet/<slug>
      (copie de projets.html, avec titre, description et images
       du projet dans le HTML, et la modale qui s'ouvre toute
       seule à l'arrivée).
   2. Dans projets.html : une liste de liens vers tous les
      projets, invisible à l'écran, remplacée par la grille.
   3. Dans about.html : le texte "À propos" de data/site.json
      écrit directement dans le HTML.
   4. Dans llms.txt : la liste des projets (bloc auto-généré).

   Les blocs injectés sont entre des marqueurs SEO-PRERENDER,
   donc le script peut tourner plusieurs fois sans rien dupliquer.
   ============================================================ */

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const SITE_URL = 'https://thibaudpages.com';
const PROJECT_DIR = 'projet';           // => /projet/<slug>

// ── Utilitaires ──────────────────────────────────────────────

// Même fonction que slugify() dans main.js : les deux DOIVENT rester identiques.
function slugify(s) {
  return String(s || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' et ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '') || 'projet';
}

function escapeHTML(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Copie de mdToHTML() de main.js (même rendu que la modale)
function mdToHTML(md) {
  if (!md || typeof md !== 'string') return '';
  let html = escapeHTML(md);
  html = html.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, txt, url) =>
    '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + txt + '</a>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/(?:^|[^*])\*([^*\n]+)\*(?!\*)/g, (match, content) => {
    const prefix = match.startsWith('*') ? '' : match[0];
    return prefix + '<em>' + content + '</em>';
  });
  html = html.replace(/(?:^|\n)(- .+(?:\n- .+)*)/g, (_, block) => {
    const items = block.trim().split('\n').map(l => '<li>' + l.replace(/^- /, '') + '</li>').join('');
    return '\n<ul>' + items + '</ul>';
  });
  html = html.split(/\n\n+/).map(para => {
    para = para.trim();
    if (!para) return '';
    if (para.startsWith('<ul>') || para.startsWith('<ol>')) return para;
    return '<p>' + para.replace(/\n/g, '<br>') + '</p>';
  }).join('');
  return html;
}

// Markdown → texte brut (pour meta description, JSON-LD, llms.txt)
function mdToText(md) {
  return String(md || '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`]+/g, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Coupe proprement à ~max caractères, sur un mot
function truncate(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:.\s]+$/, '') + '…';
}

function absUrl(p) {
  if (!p) return '';
  if (/^https?:\/\//i.test(p)) return p;
  return SITE_URL + '/' + String(p).replace(/^\/+/, '');
}

function isVideo(src) { return /\.(mp4|webm|mov)$/i.test(src || ''); }

// Remplace le contenu entre deux marqueurs (ou insère le bloc avant `anchor`)
function upsertBlock(html, name, block, anchorRegex) {
  const start = `<!-- SEO-PRERENDER:${name}:START -->`;
  const end = `<!-- SEO-PRERENDER:${name}:END -->`;
  const full = start + block + end;
  const re = new RegExp(escapeRe(start) + '[\\s\\S]*?' + escapeRe(end));
  if (re.test(html)) return html.replace(re, () => full);
  if (!anchorRegex.test(html)) {
    throw new Error(`Point d'insertion introuvable pour le bloc ${name}`);
  }
  return html.replace(anchorRegex, m => m + full);
}
function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

// ── Données ─────────────────────────────────────────────────

// Projets du CMS avec slug unique et URL (utilisé aussi par le sitemap)
function getProjects() {
  let list = [];
  try {
    list = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'projets.json'), 'utf8')).projects || [];
  } catch (e) {
    console.warn('⚠️ seo-prerender : projets.json illisible', e.message);
    return [];
  }
  const used = new Map();
  return list.map(p => {
    const base = slugify(p.title);
    const n = (used.get(base) || 0) + 1;
    used.set(base, n);
    const slug = n === 1 ? base : `${base}-${n}`;
    const gallery = (Array.isArray(p.images) ? p.images : [])
      .map(it => (typeof it === 'string' ? it : it && it.media))
      .filter(Boolean);
    return {
      raw: p,
      slug,
      path: `/${PROJECT_DIR}/${slug}`,
      url: `${SITE_URL}/${PROJECT_DIR}/${slug}`,
      title: p.title || '',
      titleEn: p.titleEn || p.title || '',
      cat: p.cat || '',
      year: p.year || '',
      image: p.image || '',
      gallery: gallery.length ? gallery : (p.image ? [p.image] : []),
      description: p.description || '',
      descriptionEn: p.descriptionEn || '',
    };
  });
}

function getSiteData() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'site.json'), 'utf8'));
  } catch (e) {
    return null;
  }
}

const CAT_FR = { Identity: 'Identité visuelle', Print: 'Print', Illustration: 'Illustration', Edition: 'Édition', Web: 'Web' };

// ── 1. Liste de liens (projets.html + pages projet) ─────────

function projectLinksBlock(projects) {
  const items = projects.map(p =>
    `<li><a href="${p.path}">${escapeHTML(p.title)}</a>${p.year ? ` (${escapeHTML(p.year)})` : ''}</li>`
  ).join('');
  return `<nav class="sr-only" aria-label="Liste des projets"><ul>${items}</ul></nav>`;
}

// ── 2. Page projet ──────────────────────────────────────────

function staticModalContent(p) {
  const cat = CAT_FR[p.cat] || p.cat;
  const imgs = p.gallery.filter(src => !isVideo(src)).map((src, i) =>
    `<div class="carousel-slide${i === 0 ? ' active' : ''}"><img src="${escapeHTML(absPath(src))}" alt="${escapeHTML(p.title)}${i ? ' - image ' + (i + 1) : ''}" loading="lazy"></div>`
  ).join('');
  return `
      <div class="project-modal-meta">
        <span class="project-modal-cat">${escapeHTML(cat)}</span>
        <span class="project-modal-meta-sep">—</span>
        <span class="project-modal-year">${escapeHTML(p.year)}</span>
      </div>
      <h2 class="project-modal-title">${escapeHTML(p.title)}</h2>
      ${p.description ? `<div class="project-modal-description">${mdToHTML(p.description)}</div>` : ''}
      <div class="project-modal-images"><div class="carousel-track">${imgs}</div></div>
      <p><a href="/projets">Voir tous les projets de Thibaud Pagès</a></p>
    `;
}

function absPath(src) {
  if (/^https?:\/\//i.test(src)) return src;
  return '/' + String(src).replace(/^\/+/, '');
}

function buildProjectPage(template, p, projects) {
  const descText = mdToText(p.description);
  const metaDesc = truncate(descText || `${p.title}, projet de Thibaud Pagès, graphiste et illustrateur freelance en Pays de Gex.`, 158);
  const pageTitle = `${p.title} | Thibaud Pagès, graphiste Pays de Gex`;
  const ogImage = absUrl(p.image && !isVideo(p.image) ? p.image : 'public/og-image.png');
  const images = p.gallery.filter(src => !isVideo(src)).map(absUrl);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    '@id': p.url + '#work',
    name: p.title,
    alternateName: p.titleEn !== p.title ? p.titleEn : undefined,
    url: p.url,
    description: descText || undefined,
    genre: CAT_FR[p.cat] || p.cat || undefined,
    dateCreated: p.year || undefined,
    inLanguage: 'fr',
    image: images.length ? images : undefined,
    creator: { '@id': `${SITE_URL}/#person` },
    publisher: { '@id': `${SITE_URL}/#business` },
    isPartOf: { '@id': `${SITE_URL}/#website` },
  };
  const breadcrumb = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Accueil', item: `${SITE_URL}/` },
      { '@type': 'ListItem', position: 2, name: 'Projets', item: `${SITE_URL}/projets` },
      { '@type': 'ListItem', position: 3, name: p.title, item: p.url },
    ],
  };

  let html = template;
  const e = escapeHTML;
  const setAttr = (re, value) => { html = html.replace(re, (m, a, b) => a + value + b); };

  // <base> : la page vit dans /projet/, tous les chemins relatifs du site
  // (style.css, config.js, projets.html...) doivent partir de la racine.
  html = html.replace(/<meta charset="UTF-8">/, m => m + '\n  <base href="/">');

  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${e(pageTitle)}</title>`);
  setAttr(/(<meta name="description" content=")[^"]*(")/, e(metaDesc));
  setAttr(/(<link rel="canonical" href=")[^"]*(")/, p.url);
  setAttr(/(<meta property="og:type" content=")[^"]*(")/, 'article');
  setAttr(/(<meta property="og:title" content=")[^"]*(")/, e(pageTitle));
  setAttr(/(<meta property="og:description" content=")[^"]*(")/, e(metaDesc));
  setAttr(/(<meta property="og:url" content=")[^"]*(")/, p.url);
  setAttr(/(<meta property="og:image" content=")[^"]*(")/, ogImage);
  setAttr(/(<meta name="twitter:title" content=")[^"]*(")/, e(pageTitle));
  setAttr(/(<meta name="twitter:description" content=")[^"]*(")/, e(metaDesc));
  setAttr(/(<meta name="twitter:image" content=")[^"]*(")/, ogImage);
  // L'image OG du projet n'a pas forcément les dimensions 1200x630
  html = html.replace(/\s*<meta property="og:image:(width|height)" content="\d+">/g, '');

  html = html.replace(/JSON-LD : CollectionPage/, 'JSON-LD : CreativeWork + fil d\'Ariane');
  html = html.replace(
    /<script type="application\/ld\+json">[\s\S]*?<\/script>/,
    `<script type="application/ld+json">\n${JSON.stringify(jsonLd, null, 2)}\n  </script>\n  <script type="application/ld+json">\n${JSON.stringify(breadcrumb, null, 2)}\n  </script>`
  );

  html = html.replace(/<h1 class="sr-only">[\s\S]*?<\/h1>/,
    `<h1 class="sr-only">${e(p.title)} - projet de Thibaud Pagès, graphiste et illustrateur</h1>`);

  // Marqueur lu par main.js pour ouvrir la modale du bon projet.
  // Il est DANS <main> pour disparaître quand pjax change de page.
  html = html.replace(/<main id="page-content">/, m =>
    m + `\n    <div hidden id="project-deeplink" data-slug="${e(p.slug)}" data-title-en="${e(p.titleEn + ' | Thibaud Pagès')}" data-desc-en="${e(truncate(mdToText(p.descriptionEn) || metaDesc, 158))}"></div>`);

  // Contenu de la modale pré-rempli (caché tant qu'elle n'est pas ouverte)
  html = html.replace(
    /(<div class="project-modal-inner" id="project-modal-inner">)(<\/div>)/,
    (m, a, b) => a + staticModalContent(p) + b
  );

  return html;
}

// ── 3. About ────────────────────────────────────────────────

function paragraphToHTML(item) {
  if (typeof item === 'string') return `<p>${item}</p>`;
  if (item && typeof item === 'object' && typeof item.text === 'string') {
    return `<p${item.spacer ? ' class="is-spacer"' : ''}>${item.text}</p>`;
  }
  return '';
}

function prerenderAbout(site) {
  const file = path.join(ROOT, 'about.html');
  if (!site || !site.about || !fs.existsSync(file)) return false;
  let html = fs.readFileSync(file, 'utf8');
  const about = site.about;
  // Même HTML que renderAbout() dans main.js
  const fill = (id, inner) => {
    const re = new RegExp(`(<div class="[^"]*" id="${id}">)[\\s\\S]*?(</div>)`);
    html = html.replace(re, (m, a, b) => a + inner + b);
  };
  if (about.image) {
    fill('about-image', `<img src="${about.image}" alt="Portrait de Thibaud Pagès, graphiste et illustrateur freelance">`);
  }
  if (Array.isArray(about.paragraphs)) fill('about-text-fr', about.paragraphs.map(paragraphToHTML).join(''));
  if (Array.isArray(about.paragraphsEn)) fill('about-text-en', about.paragraphsEn.map(paragraphToHTML).join(''));
  fs.writeFileSync(file, html, 'utf8');
  return true;
}

// ── 4. llms.txt ─────────────────────────────────────────────

function updateLlms(projects) {
  const file = path.join(ROOT, 'llms.txt');
  if (!fs.existsSync(file)) return;
  let txt = fs.readFileSync(file, 'utf8');
  const lines = projects.map(p => {
    const summary = truncate(mdToText(p.description), 220);
    const cat = CAT_FR[p.cat] || p.cat;
    return `- [${p.title}](${p.url}) (${cat}, ${p.year})${summary ? ' : ' + summary : ''}`;
  }).join('\n');
  const start = '<!-- SEO-PRERENDER:PROJETS:START -->';
  const end = '<!-- SEO-PRERENDER:PROJETS:END -->';
  const block = `${start}\n## Projets\n\nListe générée automatiquement depuis le portfolio.\n\n${lines}\n${end}`;
  const re = new RegExp(escapeRe(start) + '[\\s\\S]*?' + escapeRe(end));
  if (re.test(txt)) {
    txt = txt.replace(re, () => block);
  } else if (/\n## Zone d'intervention/.test(txt)) {
    txt = txt.replace(/\n## Zone d'intervention/, m => `\n${block}\n${m}`);
  } else {
    txt = txt.trimEnd() + '\n\n' + block + '\n';
  }
  fs.writeFileSync(file, txt, 'utf8');
}

// ── Lancement ───────────────────────────────────────────────

function run() {
  const projects = getProjects();
  const site = getSiteData();
  const links = projectLinksBlock(projects);

  // projets.html : liste de liens dans la grille (remplacée par le JS)
  const projetsFile = path.join(ROOT, 'projets.html');
  let projetsHtml = fs.readFileSync(projetsFile, 'utf8');
  projetsHtml = upsertBlock(projetsHtml, 'LIENS', links, /<div class="grid" id="grid">/);
  fs.writeFileSync(projetsFile, projetsHtml, 'utf8');

  // Pages projet (repart d'une version propre du template)
  const outDir = path.join(ROOT, PROJECT_DIR);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  for (const p of projects) {
    fs.writeFileSync(path.join(outDir, p.slug + '.html'), buildProjectPage(projetsHtml, p, projects), 'utf8');
  }

  const aboutOk = prerenderAbout(site);
  updateLlms(projects);

  console.log(`✓ seo-prerender : ${projects.length} pages projet dans /${PROJECT_DIR}/, liens dans projets.html${aboutOk ? ', texte about pré-rempli' : ''}, llms.txt à jour`);
}

module.exports = { getProjects, slugify, run };

if (require.main === module) run();
