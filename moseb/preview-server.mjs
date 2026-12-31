#!/usr/bin/env node
/**
 * Local standalone preview server for the PennyBloom Blogger theme.
 * Usage: node preview-server.mjs (serves http://localhost:4173)
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4173;

const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

const read = (rel) => fs.readFileSync(path.join(__dirname, rel), 'utf-8');

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const SAMPLE_POSTS = [
  {
    title: 'Why Most Monthly Budgets Quietly Break by Week Three',
    url: '/?view=post',
    thumb: '/assets/images/cat-money-management.jpg',
    date: 'December 18, 2026',
    labels: ['Featured', 'Money Management'],
    excerpt: 'Rigid spreadsheets rarely account for decision fatigue or social pressure. Here is how to structure spending categories around real behaviour.',
  },
  {
    title: 'The Hidden Psychology Behind Minimum Credit Card Payments',
    url: '/?view=post',
    thumb: '/assets/images/cat-debts-credits.jpg',
    date: 'December 12, 2026',
    labels: ['Featured', 'Debts & Credits'],
    excerpt: 'Small monthly minimums feel manageable on the surface while quietly anchoring years of future income to compounding interest.',
  },
  {
    title: 'Why Saving Alone Rarely Feels Like Building Wealth',
    url: '/?view=post',
    thumb: '/assets/images/cat-wealth-building.jpg',
    date: 'December 6, 2026',
    labels: ['Featured', 'Wealth Building'],
    excerpt: 'Cash reserves buy calm and flexibility, but understanding inflation, time horizons, and compounding shifts how you deploy surplus income.',
  },
  {
    title: 'Growing Income Without Falling Into the Lifestyle Drift Trap',
    url: '/?view=post',
    thumb: '/assets/images/cat-money-making.jpg',
    date: 'November 29, 2026',
    labels: ['Featured', 'Money Making'],
    excerpt: 'Earning more changes what is possible only when your spending habits do not quietly absorb every new raise or side-project milestone.',
  },
];

function renderPreview(view = 'home') {
  const styles = read('src/styles.css');
  const scripts = read('src/scripts.js');
  const config = JSON.parse(read('theme-config.json'));

  const header = `
    <header class="ns-header" id="ns-header" role="banner">
      <div class="ns-header__inner">
        <p class="ns-logo"><a class="ns-logo__link" href="/?view=home"><span class="ns-logo__first">PENNY</span><span class="ns-logo__badge">BLOOM</span></a></p>
        <div class="ns-header__controls">
          <nav class="ns-nav" aria-label="Primary navigation">
            <ul class="ns-nav__list">
              <li><a class="ns-nav__link" href="/?view=label&amp;label=Money+Management">Money Management</a></li>
              <li><a class="ns-nav__link" href="/?view=label&amp;label=Debts+%26+Credits">Debts &amp; Credits</a></li>
              <li><a class="ns-nav__link" href="/?view=label&amp;label=Wealth+Building">Wealth Building</a></li>
              <li><a class="ns-nav__link" href="/?view=label&amp;label=Money+Making">Money Making</a></li>
              <li><a class="ns-nav__link" href="/?view=page">About Us</a></li>
              <li><a class="ns-nav__link" href="/?view=page">Contact Us</a></li>
            </ul>
          </nav>
          <button class="ns-search-trigger" id="ns-search-trigger" type="button" aria-label="Open search">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="16.65" y1="16.65" x2="21" y2="21"/></svg>
          </button>
          <button class="ns-mobile-toggle" id="ns-mobile-toggle" type="button" aria-controls="ns-mobile-drawer" aria-expanded="false" aria-label="Open menu">
            <svg class="ns-icon-menu" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/></svg>
            <svg class="ns-icon-close" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/></svg>
          </button>
        </div>
      </div>
      <div class="ns-mobile-drawer" id="ns-mobile-drawer" hidden>
        <nav class="ns-mobile-drawer__card"><ul class="ns-mobile-drawer__list">
          <li><a class="ns-mobile-drawer__link" href="/?view=label&amp;label=Money+Management">Money Management</a></li>
          <li><a class="ns-mobile-drawer__link" href="/?view=label&amp;label=Debts+%26+Credits">Debts &amp; Credits</a></li>
          <li><a class="ns-mobile-drawer__link" href="/?view=label&amp;label=Wealth+Building">Wealth Building</a></li>
          <li><a class="ns-mobile-drawer__link" href="/?view=label&amp;label=Money+Making">Money Making</a></li>
          <li><a class="ns-mobile-drawer__link" href="/?view=page">About Us</a></li>
          <li><a class="ns-mobile-drawer__link" href="/?view=page">Contact Us</a></li>
        </ul></nav>
      </div>
    </header>
    <div class="ns-search-modal" id="ns-search-modal" hidden role="dialog" aria-modal="true">
      <form class="ns-search-modal__bar" action="/" method="get">
        <input type="hidden" name="view" value="search"/>
        <input class="ns-search-modal__input" id="ns-search-modal-input" type="search" name="q" placeholder="Search PennyBloom..."/>
        <button class="ns-search-modal__submit" type="submit" aria-label="Submit search">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><line x1="16.65" y1="16.65" x2="21" y2="21"/></svg>
        </button>
      </form>
    </div>`;

  const footer = `
    <footer class="ns-footer">
      <div class="ns-footer__columns">
        <div>
          <p class="ns-logo ns-logo--inverted"><a class="ns-logo__link" href="/?view=home"><span class="ns-logo__first">PENNY</span><span class="ns-logo__badge">BLOOM</span></a></p>
          <p class="ns-footer__mission">PennyBloom is an independent personal finance and financial lifestyle publication founded by BM Asoshido. Through research, personal experiences and practical analysis, we explore money management, spending behaviour, saving, debt, wealth-building and the decisions that shape financial well-being. Our mission is to help readers understand their financial habits, question familiar money advice and make more informed financial decisions.</p>
        </div>
        <div>
          <h3 class="ns-footer__heading">Useful Links</h3>
          <ul class="ns-footer__links">
            <li><a href="/?view=page">About Us</a></li>
            <li><a href="/?view=page">Contact Us</a></li>
            <li><a href="/?view=blog">Blog</a></li>
          </ul>
        </div>
        <div>
          <h3 class="ns-footer__heading">Let's Stay in Touch</h3>
          <div class="ns-social-pills">
            <a class="ns-social-pill" href="${config.brand.pinterestUrl}" target="_blank" rel="noreferrer noopener">Pinterest</a>
            <a class="ns-social-pill" href="mailto:${config.brand.email}">Mail</a>
          </div>
        </div>
      </div>
      <p class="ns-footer__factcheck">Every article on PennyBloom is researched, reviewed for clarity, and carefully proofread before publication.</p>
      <hr class="ns-footer__divider"/>
      <p class="ns-footer__copyright">&copy; 2026 PennyBloom | All Rights Reserved</p>
    </footer>`;

  const homeMain = `
    <section class="ns-hero">
      <div class="ns-hero__columns">
        <div>
          <h1 class="ns-hero__title">Understand Your Money.<br/>Make Thoughtful Decisions.</h1>
          <p class="ns-hero__lead">Explore money management, spending behaviour, saving, debt, and wealth-building from a deeper standpoint. Through research, personal experiences, and practical analysis, PennyBloom helps you question familiar money advice and build lasting financial stability.</p>
          <a class="ns-hard-shadow-btn" href="/?view=blog">Explore PennyBloom</a>
        </div>
        <div class="ns-hero__frame-wrap">
          <figure class="ns-hero__photo"><img src="/assets/images/hero-pennybloom.jpg" alt="Modern glass skyscrapers and financial district architecture behind a palm tree"/></figure>
        </div>
      </div>
    </section>
    <section class="ns-categories">
      <h2 class="ns-categories__heading">Where would you like to start?</h2>
      <div class="ns-categories__grid">
        <article class="ns-cat-card"><figure class="ns-cat-card__image"><img src="/assets/images/cat-money-management.jpg" alt="Laptop spreadsheet, phone calculator, printed financial charts, and dollar bills on a wooden desk"/></figure><a class="ns-overlap-btn" href="/?view=label&amp;label=Money+Management">Show Me More</a><h3 class="ns-cat-card__label">Money Management</h3></article>
        <article class="ns-cat-card"><figure class="ns-cat-card__image"><img class="ns-cat-card__img--debts" src="/assets/images/cat-debts-credits.jpg" alt="Illustration of a Debtor banner crossed out in red above rope-bound hands"/></figure><a class="ns-overlap-btn" href="/?view=label&amp;label=Debts+%26+Credits">Show Me More</a><h3 class="ns-cat-card__label">Debts &amp; Credits</h3></article>
        <article class="ns-cat-card"><figure class="ns-cat-card__image"><img src="/assets/images/cat-wealth-building.jpg" alt="Stepped glass-and-steel skyscrapers rising against a pale cloudy sky symbolizing Wealth Building"/></figure><a class="ns-overlap-btn" href="/?view=label&amp;label=Wealth+Building">Show Me More</a><h3 class="ns-cat-card__label">Wealth Building</h3></article>
        <article class="ns-cat-card"><figure class="ns-cat-card__image"><img class="ns-cat-card__img--making" src="/assets/images/cat-money-making.jpg" alt="White canvas money bag filled with dollar bills behind gold and silver coins on a wooden table"/></figure><a class="ns-overlap-btn" href="/?view=label&amp;label=Money+Making">Show Me More</a><h3 class="ns-cat-card__label">Money Making</h3></article>
      </div>
    </section>
    <section class="ns-author-section"><div class="ns-author-columns"><div class="ns-polaroid-stack"><div class="ns-polaroid ns-polaroid--top"><img src="/assets/images/founder-workspace.jpg" alt="BM Asoshido holding a smartphone while seated at a table"/></div><div class="ns-polaroid ns-polaroid--bottom"><img src="/assets/images/founder-bm-asoshido.jpg" alt="BM Asoshido, founder of PennyBloom, in a double-breasted red suit"/><p class="ns-polaroid-signature">BM Asoshido</p></div></div><div class="ns-author__bio"><p class="ns-author__eyebrow">Meet The Founder</p><h2 class="ns-author__greeting">BM Asoshido</h2><p>BM Asoshido is the founder of PennyBloom, an independent personal finance publication exploring money, financial behaviour and the decisions that shape people's financial lives. My interest in personal finance goes beyond conventional money-management principles, focusing on why people make certain financial decisions, how everyday behaviours influence financial outcomes and why familiar financial advice does not always produce the expected results.</p><p>Through PennyBloom, BM combines personal experiences, research, financial analysis and practical perspectives to examine money from a deeper standpoint. My approach is guided by curiosity, critical thinking and a commitment to understand the factors behind people's financial choices.</p><p>My vision is to encourage more informed conversations about money and help readers develop a clearer understanding of their financial habits, make thoughtful decisions and build greater financial stability over time.</p><div class="ns-author__cta"><a class="ns-hard-shadow-btn" href="/?view=page">Learn More About PennyBloom</a></div></div></div></section>`;

  const main = view === 'home' ? homeMain : `<div class="ns-error-main"><div class="ns-error-inner"><h1 class="ns-error-code">${escapeHtml(view.toUpperCase())}</h1><p class="ns-error-text">Use the PennyBloom Theme Studio preview bar for full multi-view previews.</p><a class="ns-hard-shadow-btn" href="/?view=home">Back to Homepage</a></div></div>`;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
    <link href="https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Montserrat:wght@400;500;600;700;800&display=swap" rel="stylesheet"/>
    <style>${styles}</style></head><body><div class="ns-site">${header}<main class="ns-main">${main}</main>${footer}</div>
    <script>window.__NS_PREVIEW_MODE__=true;window.__NS_PREVIEW_FEED__=function(l,n){var s=${JSON.stringify(SAMPLE_POSTS)};var r=l?s.filter(function(p){return p.labels.indexOf(l)!==-1;}):s;return{posts:r.slice(0,n||6),total:r.length};};window.PENNYBLOOM_CONFIG=${JSON.stringify(config)};${scripts}</script></body></html>`;
}

http
  .createServer((req, res) => {
    const url = new URL(req.url || '/', `http://localhost:${PORT}`);
    if (url.pathname.startsWith('/assets/')) {
      const filePath = path.resolve(__dirname, '.' + url.pathname);
      if (filePath.startsWith(path.join(__dirname, 'assets')) && fs.existsSync(filePath)) {
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        fs.createReadStream(filePath).pipe(res);
        return;
      }
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderPreview(url.searchParams.get('view') || 'home'));
  })
  .listen(PORT, '127.0.0.1', () => {
    console.log(`PennyBloom local preview: http://localhost:${PORT}`);
  });
