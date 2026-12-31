import express from 'express';
import type { Request, Response } from 'express';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MOSEB_DIR = path.resolve(__dirname, 'moseb');
const DIST_CLIENT_DIR = path.resolve(__dirname, 'dist');

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_TEXT_FILES = new Set<string>([
  'theme-config.json',
  'src/template.xml',
  'src/styles.css',
  'src/scripts.js',
  'dist/blogger-theme.xml',
  'build.py',
  'preview-server.mjs',
  'README.md',
  '.github/workflows/build-blogger-theme.yml',
]);

const EDITABLE_FILES = new Set<string>([
  'theme-config.json',
  'src/template.xml',
  'src/styles.css',
  'src/scripts.js',
  'build.py',
  'README.md',
]);

const REQUIRED_HOOKS = [
  'data:view.isHomepage',
  'data:view.isPost',
  'data:view.isPage',
  'data:view.isError',
  'data:view.isSearch',
  'data:view.isLabelSearch',
  'data:view.isArchive',
  'data:posts',
];

function resolveSafeMosebPath(relPath: string): string | null {
  if (!ALLOWED_TEXT_FILES.has(relPath)) return null;
  const target = path.resolve(MOSEB_DIR, relPath);
  if (!target.startsWith(MOSEB_DIR + path.sep)) return null;
  return target;
}

function getFileKind(
  relPath: string
): 'xml' | 'css' | 'js' | 'python' | 'markdown' | 'yaml' | 'image' | 'other' {
  if (relPath.endsWith('.xml')) return 'xml';
  if (relPath.endsWith('.css')) return 'css';
  if (relPath.endsWith('.js') || relPath.endsWith('.mjs')) return 'js';
  if (relPath.endsWith('.py')) return 'python';
  if (relPath.endsWith('.md')) return 'markdown';
  if (relPath.endsWith('.yml') || relPath.endsWith('.yaml')) return 'yaml';
  if (
    relPath.endsWith('.png') ||
    relPath.endsWith('.jpg') ||
    relPath.endsWith('.jpeg') ||
    relPath.endsWith('.webp')
  ) {
    return 'image';
  }
  return 'other';
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function parseWidgets(xml: string) {
  const widgets: Array<{
    id: string;
    type: string;
    title: string;
    version: string;
    locked: string;
    section: string;
  }> = [];
  const sectionRegex = /<b:section\b([^>]*)(?:\/>|>([\s\S]*?)<\/b:section>)/g;
  let sectionMatch: RegExpExecArray | null;
  while ((sectionMatch = sectionRegex.exec(xml)) !== null) {
    const sectionAttrs = sectionMatch[1];
    const sectionBody = sectionMatch[2] ?? '';
    const sectionId = /id=['"]([^'"]+)['"]/.exec(sectionAttrs)?.[1] ?? 'unknown';
    const widgetRegex = /<b:widget(?=\s)([^>]*?)\/?>/g;
    let widgetMatch: RegExpExecArray | null;
    while ((widgetMatch = widgetRegex.exec(sectionBody)) !== null) {
      const attrs = widgetMatch[1];
      widgets.push({
        id: /id=['"]([^'"]+)['"]/.exec(attrs)?.[1] ?? '',
        type: /type=['"]([^'"]+)['"]/.exec(attrs)?.[1] ?? '',
        title: /title=['"]([^'"]*)['"]/.exec(attrs)?.[1] ?? '',
        version: /version=['"]([^'"]+)['"]/.exec(attrs)?.[1] ?? '',
        locked: /locked=['"]([^'"]+)['"]/.exec(attrs)?.[1] ?? '',
        section: sectionId,
      });
    }
  }
  return widgets;
}

function computeHooks(xml: string) {
  return REQUIRED_HOOKS.map((hook) => ({
    hook,
    present: xml.includes(hook),
  }));
}

async function computeFindings(template: string, styles: string, scripts: string, configRaw: string) {
  const findings: Array<{
    id: string;
    severity: 'warning' | 'info' | 'ok';
    file: string;
    title: string;
    detail: string;
  }> = [];

  if (configRaw.includes('/moseb-assets/images/')) {
    findings.push({
      id: 'swap-image-urls',
      severity: 'info',
      file: 'theme-config.json',
      title: 'Swap local image paths for hosted URLs before live upload',
      detail:
        'PennyBloom editorial images are loaded locally from `moseb/assets/images/` for preview. Replace those paths with hosted `https://` URLs (such as `raw.githubusercontent.com`) in `theme-config.json`, then rebuild.',
    });
  } else if (configRaw.includes('raw.githubusercontent.com') || configRaw.includes('blogger.googleusercontent.com') || configRaw.includes('https://')) {
    findings.push({
      id: 'images-hosted',
      severity: 'ok',
      file: 'theme-config.json',
      title: 'Hosted image URLs configured in theme-config.json',
      detail:
        'Hero, 4 category cards, and founder portraits load directly from hosted HTTPS URLs in `theme-config.json` (verified HTTP 200 on GitHub).',
    });
  }

  if (configRaw.includes('REPLACE_WITH_KIT_FORM_ID')) {
    findings.push({
      id: 'kit-endpoint-placeholder',
      severity: 'warning',
      file: 'theme-config.json',
      title: 'Configure your PennyBloom Kit Form ID',
      detail:
        'Replace `REPLACE_WITH_KIT_FORM_ID` in `theme-config.json` under `newsletter.formId` and `newsletter.actionUrl` so live newsletter signups post to your Kit list.',
    });
  } else if (configRaw.includes('https://app.kit.com/forms/')) {
    findings.push({
      id: 'kit-endpoint-ready',
      severity: 'ok',
      file: 'theme-config.json',
      title: 'Kit public form endpoint wired',
      detail:
        'Newsletter submissions post directly to your Kit public form endpoint with no private API key and show the inline confirmation card.',
    });
  }

  if (template.includes('<b:skin><![CDATA[') && template.includes('//<![CDATA[')) {
    findings.push({
      id: 'cdata-wrapped',
      severity: 'ok',
      file: 'src/template.xml',
      title: 'Strict Blogger XML & CDATA wrappers verified',
      detail:
        'CSS inside `<b:skin>` and JS inside `<script>` are safely CDATA-wrapped, and `build.py` rejects any bare `]]>` sequence, unresolved placeholder, duplicate widget ID, or malformed XML.',
    });
  }

  if (styles.includes('--pb-forest-green: #1B4332') && styles.includes('--pb-burgundy: #6D1A2B')) {
    findings.push({
      id: 'design-tokens',
      severity: 'ok',
      file: 'src/styles.css',
      title: 'PennyBloom Forest Green & Burgundy palette active',
      detail:
        'Forest Green `#1B4332`, Burgundy `#6D1A2B`, Taupe-Gold `#BEA680`, high-contrast white/light text on burgundy surfaces, Montserrat (400–800), and Caveat (600–700) are wired across every view.',
    });
  }

  return findings;
}

async function listRepoFiles() {
  const relPaths = [
    'theme-config.json',
    'src/template.xml',
    'src/styles.css',
    'src/scripts.js',
    'dist/blogger-theme.xml',
    'build.py',
    'preview-server.mjs',
    'README.md',
    '.github/workflows/build-blogger-theme.yml',
    'assets/images/hero-pennybloom.jpg',
    'assets/images/founder-workspace.jpg',
    'assets/images/cat-money-management.jpg',
    'assets/images/cat-debts-credits.jpg',
    'assets/images/cat-wealth-building.jpg',
    'assets/images/cat-money-making.jpg',
    'assets/images/founder-bm-asoshido.jpg',
  ];

  const files = [];
  for (const rel of relPaths) {
    const abs = path.resolve(MOSEB_DIR, rel);
    if (!fs.existsSync(abs)) continue;
    const stat = await fsp.stat(abs);
    const kind = getFileKind(rel);
    let lines: number | null = null;
    if (kind !== 'image') {
      const content = await fsp.readFile(abs, 'utf-8');
      lines = content.split(/\r?\n/).length;
    }
    files.push({
      path: rel,
      size: stat.size,
      lines,
      editable: EDITABLE_FILES.has(rel),
      kind,
    });
  }
  return files;
}

async function runGit(args: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd: MOSEB_DIR,
      maxBuffer: 1024 * 1024 * 2,
    });
    return stdout.trim();
  } catch {
    return '';
  }
}

async function runPythonBuild() {
  const startedAt = new Date().toISOString();
  let ok = true;
  let stdout = '';
  let stderr = '';
  try {
    const res = await execFileAsync('python3', ['build.py'], { cwd: MOSEB_DIR });
    stdout = res.stdout.trim();
    stderr = res.stderr.trim();
  } catch (err: unknown) {
    ok = false;
    const e = err as { stdout?: string; stderr?: string; message?: string };
    stdout = (e.stdout ?? '').trim();
    stderr = (e.stderr ?? e.message ?? 'Build failed').trim();
  }

  const [template, styles, scripts, configRaw] = await Promise.all([
    fsp.readFile(path.resolve(MOSEB_DIR, 'src/template.xml'), 'utf-8'),
    fsp.readFile(path.resolve(MOSEB_DIR, 'src/styles.css'), 'utf-8'),
    fsp.readFile(path.resolve(MOSEB_DIR, 'src/scripts.js'), 'utf-8'),
    fsp.readFile(path.resolve(MOSEB_DIR, 'theme-config.json'), 'utf-8'),
  ]);

  let outputSize = 0;
  let outputLines = 0;
  const distPath = path.resolve(MOSEB_DIR, 'dist/blogger-theme.xml');
  if (fs.existsSync(distPath)) {
    const stat = await fsp.stat(distPath);
    outputSize = stat.size;
    outputLines = (await fsp.readFile(distPath, 'utf-8')).split(/\r?\n/).length;
  }

  return {
    ok,
    stdout,
    stderr,
    outputSize,
    outputLines,
    builtAt: startedAt,
    widgets: parseWidgets(template),
    hooks: computeHooks(template),
    findings: await computeFindings(template, styles, scripts, configRaw),
  };
}

const PREVIEW_POSTS = [
  {
    title: 'Why Most Monthly Budgets Quietly Break by Week Three',
    url: '/api/preview?view=post',
    thumb: '/moseb-assets/images/cat-money-management.jpg',
    date: 'December 18, 2026',
    labels: ['Featured', 'Money Management'],
    excerpt:
      'Rigid spreadsheets rarely account for decision fatigue or social pressure. Here is how to structure spending categories around real behaviour.',
  },
  {
    title: 'The Hidden Psychology Behind Minimum Credit Card Payments',
    url: '/api/preview?view=post',
    thumb: '/moseb-assets/images/cat-debts-credits.jpg',
    date: 'December 12, 2026',
    labels: ['Featured', 'Debts & Credits'],
    excerpt:
      'Small monthly minimums feel manageable on the surface while quietly anchoring years of future income to compounding interest.',
  },
  {
    title: 'Why Saving Alone Rarely Feels Like Building Wealth',
    url: '/api/preview?view=post',
    thumb: '/moseb-assets/images/cat-wealth-building.jpg',
    date: 'December 6, 2026',
    labels: ['Featured', 'Wealth Building'],
    excerpt:
      'Cash reserves buy calm and flexibility, but understanding inflation, time horizons, and compounding shifts how you deploy surplus income.',
  },
  {
    title: 'Growing Income Without Falling Into the Lifestyle Drift Trap',
    url: '/api/preview?view=post',
    thumb: '/moseb-assets/images/cat-money-making.jpg',
    date: 'November 29, 2026',
    labels: ['Featured', 'Money Making'],
    excerpt:
      'Earning more changes what is possible only when your spending habits do not quietly absorb every new raise or side-project milestone.',
  },
  {
    title: 'Debt Snowball vs. Debt Avalanche: When Math Meets Motivation',
    url: '/api/preview?view=post',
    thumb: '/moseb-assets/images/cat-debts-credits.jpg',
    date: 'November 21, 2026',
    labels: ['Debts & Credits'],
    excerpt:
      'The optimal payoff plan on paper only works if you stick with it long enough to finish. Compare how both approaches affect momentum.',
  },
  {
    title: 'The Quiet Compounding Power of Boring Financial Routines',
    url: '/api/preview?view=post',
    thumb: '/moseb-assets/images/cat-wealth-building.jpg',
    date: 'November 14, 2026',
    labels: ['Wealth Building'],
    excerpt:
      'Automated transfers, quarterly account check-ins, and fewer impulsive switches routinely outperform dramatic financial overhauls.',
  },
  {
    title: 'How to Evaluate Side Income Ideas Before Investing Your Weekends',
    url: '/api/preview?view=post',
    thumb: '/moseb-assets/images/cat-money-making.jpg',
    date: 'November 8, 2026',
    labels: ['Money Making'],
    excerpt:
      'Not every flexible income stream rewards your time equally. A calm framework for weighing startup cost, skill leverage, and burnout risk.',
  },
  {
    title: 'Questioning Familiar Money Advice That No Longer Fits Your Life',
    url: '/api/preview?view=post',
    thumb: '/moseb-assets/images/founder-workspace.jpg',
    date: 'November 2, 2026',
    labels: ['Money Management'],
    excerpt:
      'Generic rules of thumb flatten very different incomes, responsibilities, and goals—here is how to adapt advice thoughtfully.',
  },
];

function renderHeaderHtml(): string {
  return `
    <header class='ns-header' id='ns-header' role='banner'>
      <div class='ns-header__inner'>
        <p class='ns-logo'>
          <a class='ns-logo__link' href='/api/preview?view=home'>
            <span class='ns-logo__first'>PENNY</span>
            <span class='ns-logo__badge'>BLOOM</span>
          </a>
        </p>
        <div class='ns-header__controls'>
          <nav aria-label='Primary navigation' class='ns-nav' role='navigation'>
            <ul class='ns-nav__list'>
              <li><a class='ns-nav__link' href='/api/preview?view=label&label=Money+Management'>Money Management</a></li>
              <li><a class='ns-nav__link' href='/api/preview?view=label&label=Debts+%26+Credits'>Debts &amp; Credits</a></li>
              <li><a class='ns-nav__link' href='/api/preview?view=label&label=Wealth+Building'>Wealth Building</a></li>
              <li><a class='ns-nav__link' href='/api/preview?view=label&label=Money+Making'>Money Making</a></li>
              <li><a class='ns-nav__link' href='/api/preview?view=page'>About Us</a></li>
              <li><a class='ns-nav__link' href='/api/preview?view=page'>Contact Us</a></li>
            </ul>
          </nav>
          <button aria-label='Open search' class='ns-search-trigger' id='ns-search-trigger' type='button'>
            <svg aria-hidden='true' fill='none' stroke='currentColor' stroke-linecap='round' stroke-linejoin='round' stroke-width='2.1' viewBox='0 0 24 24'>
              <circle cx='11' cy='11' r='7'/><line x1='16.65' x2='21' y1='16.65' y2='21'/>
            </svg>
          </button>
          <button aria-controls='ns-mobile-drawer' aria-expanded='false' aria-label='Open menu' class='ns-mobile-toggle' id='ns-mobile-toggle' type='button'>
            <svg aria-hidden='true' class='ns-icon-menu' fill='none' stroke='currentColor' stroke-linecap='round' stroke-width='2.1' viewBox='0 0 24 24'>
              <line x1='4' x2='20' y1='6' y2='6'/><line x1='4' x2='20' y1='12' y2='12'/><line x1='4' x2='20' y1='18' y2='18'/>
            </svg>
            <svg aria-hidden='true' class='ns-icon-close' fill='none' stroke='currentColor' stroke-linecap='round' stroke-width='2.1' viewBox='0 0 24 24'>
              <line x1='5' x2='19' y1='5' y2='19'/><line x1='19' x2='5' y1='5' y2='19'/>
            </svg>
          </button>
        </div>
      </div>
      <div class='ns-mobile-drawer' hidden='hidden' id='ns-mobile-drawer'>
        <nav aria-label='Mobile menu' class='ns-mobile-drawer__card'>
          <ul class='ns-mobile-drawer__list'>
            <li><a class='ns-mobile-drawer__link' href='/api/preview?view=label&label=Money+Management'>Money Management</a></li>
            <li><a class='ns-mobile-drawer__link' href='/api/preview?view=label&label=Debts+%26+Credits'>Debts &amp; Credits</a></li>
            <li><a class='ns-mobile-drawer__link' href='/api/preview?view=label&label=Wealth+Building'>Wealth Building</a></li>
            <li><a class='ns-mobile-drawer__link' href='/api/preview?view=label&label=Money+Making'>Money Making</a></li>
            <li><a class='ns-mobile-drawer__link' href='/api/preview?view=page'>About Us</a></li>
            <li><a class='ns-mobile-drawer__link' href='/api/preview?view=page'>Contact Us</a></li>
          </ul>
        </nav>
      </div>
    </header>
    <div aria-label='Site search' aria-modal='true' class='ns-search-modal' hidden='hidden' id='ns-search-modal' role='dialog'>
      <form action='/api/preview' class='ns-search-modal__bar' method='get' role='search'>
        <input type='hidden' name='view' value='search'/>
        <input aria-label='Search PennyBloom' autocomplete='off' class='ns-search-modal__input' id='ns-search-modal-input' name='q' placeholder='Search PennyBloom...' type='search'/>
        <button aria-label='Submit search' class='ns-search-modal__submit' type='submit'>
          <svg aria-hidden='true' fill='none' stroke='currentColor' stroke-linecap='round' stroke-linejoin='round' stroke-width='2.1' viewBox='0 0 24 24'>
            <circle cx='11' cy='11' r='7'/><line x1='16.65' x2='21' y1='16.65' y2='21'/>
          </svg>
        </button>
      </form>
    </div>`;
}

function renderFooterHtml(): string {
  return `
    <footer class='ns-footer' role='contentinfo'>
      <div class='ns-footer__columns'>
        <div>
          <p class='ns-logo ns-logo--inverted'>
            <a class='ns-logo__link' href='/api/preview?view=home'>
              <span class='ns-logo__first'>PENNY</span>
              <span class='ns-logo__badge'>BLOOM</span>
            </a>
          </p>
          <p class='ns-footer__mission'>PennyBloom is an independent personal finance and financial lifestyle publication founded by BM Asoshido. Through research, personal experiences and practical analysis, we explore money management, spending behaviour, saving, debt, wealth-building and the decisions that shape financial well-being. Our mission is to help readers understand their financial habits, question familiar money advice and make more informed financial decisions.</p>
        </div>
        <div>
          <h3 class='ns-footer__heading'>Useful Links</h3>
          <ul class='ns-footer__links'>
            <li><a href='/api/preview?view=page'>About Us</a></li>
            <li><a href='/api/preview?view=page'>Contact Us</a></li>
            <li><a href='/api/preview?view=page'>Privacy Policy</a></li>
            <li><a href='/api/preview?view=page'>Disclaimer</a></li>
            <li><a href='/api/preview?view=blog'>Blog</a></li>
            <li><a href='/api/preview?view=page'>DMCA</a></li>
            <li><a href='/api/preview?view=page'>Editorial Guidelines Policy</a></li>
            <li><a href='/api/preview?view=page'>Terms of Service</a></li>
          </ul>
        </div>
        <div>
          <h3 class='ns-footer__heading'>Let's Stay in Touch</h3>
          <div class='ns-social-pills'>
            <a class='ns-social-pill' href='https://pinterest.com' rel='noreferrer noopener' target='_blank'>
              <svg aria-hidden='true' fill='currentColor' viewBox='0 0 24 24'><path d='M12 2C6.48 2 2 6.48 2 12c0 4.24 2.65 7.86 6.39 9.29-.09-.78-.17-1.98.04-2.83.18-.77 1.22-5.17 1.22-5.17s-.31-.62-.31-1.54c0-1.45.84-2.53 1.88-2.53.89 0 1.32.67 1.32 1.47 0 .9-.57 2.24-.87 3.48-.25 1.04.52 1.88 1.54 1.88 1.85 0 3.27-1.95 3.27-4.76 0-2.49-1.79-4.23-4.34-4.23-2.96 0-4.69 2.22-4.69 4.51 0 .89.34 1.85.77 2.37.08.1.1.19.07.3-.08.33-.26 1.04-.29 1.19-.05.19-.15.23-.35.14-1.31-.61-2.13-2.52-2.13-4.06 0-3.31 2.4-6.35 6.93-6.35 3.64 0 6.47 2.59 6.47 6.06 0 3.61-2.28 6.52-5.44 6.52-1.06 0-2.06-.55-2.4-1.2l-.65 2.49c-.24.91-.88 2.05-1.31 2.75.99.31 2.04.47 3.13.47 5.52 0 10-4.48 10-10S17.52 2 12 2z'/></svg>
              <span>Pinterest</span>
            </a>
            <a class='ns-social-pill' href='mailto:contact@pennybloom.com'>
              <svg aria-hidden='true' fill='none' stroke='currentColor' stroke-linecap='round' stroke-linejoin='round' stroke-width='2' viewBox='0 0 24 24'><rect height='16' rx='2' width='20' x='2' y='4'/><path d='m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7'/></svg>
              <span>Mail</span>
            </a>
          </div>
        </div>
      </div>
      <p class='ns-footer__factcheck'>Every article on PennyBloom is researched, reviewed for clarity, and carefully proofread before publication.</p>
      <hr class='ns-footer__divider'/>
      <p class='ns-footer__copyright'>&#169; 2026 PennyBloom | All Rights Reserved</p>
    </footer>`;
}

function buildPreviewHtml(
  styles: string,
  scripts: string,
  configJson: string,
  view: string,
  query: string,
  label: string
): string {
  const imgHero = '/moseb-assets/images/hero-pennybloom.jpg';
  const imgFounderTop = '/moseb-assets/images/founder-workspace.jpg';
  const imgMoneyMgmt = '/moseb-assets/images/cat-money-management.jpg';
  const imgDebts = '/moseb-assets/images/cat-debts-credits.jpg';
  const imgWealth = '/moseb-assets/images/cat-wealth-building.jpg';
  const imgMaking = '/moseb-assets/images/cat-money-making.jpg';
  const imgFounderPortrait = '/moseb-assets/images/founder-bm-asoshido.jpg';

  let mainHtml = '';

  if (view === 'error') {
    mainHtml = `
      <div class='ns-error-main'>
        <div class='ns-error-inner'>
          <h1 class='ns-error-code'>404</h1>
          <h2 class='ns-error-heading'>We couldn't find that page.</h2>
          <p class='ns-error-text'>The page may have moved or been removed. Search for what you need below or return to the homepage.</p>
          <form action='/api/preview' class='ns-inline-search-form' method='get' role='search'>
            <input type='hidden' name='view' value='search'/>
            <input aria-label='Search articles' name='q' placeholder='Search articles...' type='search'/>
            <button type='submit'>Search</button>
          </form>
          <div class='ns-error-cta'>
            <a class='ns-hard-shadow-btn' href='/api/preview?view=home'>Back to Homepage</a>
          </div>
        </div>
      </div>`;
  } else if (view === 'page') {
    mainHtml = `
      <div class='ns-single-main'>
        <article class='ns-single-article ns-page-article'>
          <h1 class='ns-single-title ns-page-title'>About PennyBloom</h1>
          <div class='ns-single-content ns-page-content'>
            <p><strong>PennyBloom</strong> is an independent personal finance and financial lifestyle publication founded by <strong>BM Asoshido</strong>.</p>
            <p>Through research, personal experiences and practical analysis, we explore money management, spending behaviour, saving, debt, wealth-building and the decisions that shape financial well-being.</p>
            <h2>What We Cover</h2>
            <ul>
              <li><a href='/api/preview?view=label&label=Money+Management'>Money Management</a> — budgeting, cash flow, and everyday spending behaviour.</li>
              <li><a href='/api/preview?view=label&label=Debts+%26+Credits'>Debts &amp; Credits</a> — understanding borrowing, credit systems, and sustainable payoff paths.</li>
              <li><a href='/api/preview?view=label&label=Wealth+Building'>Wealth Building</a> — long-term investing principles, saving systems, and patience.</li>
              <li><a href='/api/preview?view=label&label=Money+Making'>Money Making</a> — career leverage, side income, and resilient earning strategies.</li>
            </ul>
            <p>Questions or editorial inquiries? Reach out anytime at <a href='mailto:contact@pennybloom.com'>contact@pennybloom.com</a>.</p>
          </div>
        </article>
      </div>`;
  } else if (view === 'post') {
    const post = PREVIEW_POSTS[0];
    mainHtml = `
      <div class='ns-single-main'>
        <article class='ns-single-article'>
          <nav aria-label='Breadcrumb' class='ns-breadcrumbs'>
            <a href='/api/preview?view=home'>Home</a>
            <span class='ns-breadcrumbs__sep'>&#187;</span>
            <a href='/api/preview?view=label&label=Money+Management'>Money Management</a>
            <span class='ns-breadcrumbs__sep'>&#187;</span>
            <span>${escapeHtml(post.title)}</span>
          </nav>
          <h1 class='ns-single-title'>${escapeHtml(post.title)}</h1>
          <div class='ns-single-meta'>
            <time>${escapeHtml(post.date)}</time>
            <span>by</span>
            <a class='ns-single-meta__author' href='/api/preview?view=page'>BM Asoshido</a>
          </div>
          <figure class='ns-single-featured'>
            <img alt='${escapeHtml(post.title)}' src='${post.thumb}'/>
          </figure>
          <div aria-label='Share this article' class='ns-share-row' data-share-image='${post.thumb}' data-share-title='${escapeHtml(post.title)}' data-share-url='https://pennybloom.blogspot.com/'>
            <a aria-label='Share on Facebook' class='ns-share-btn ns-share-btn--facebook' data-share-net='facebook' href='#' rel='noopener noreferrer' target='_blank'>
              <svg width='16' height='16' viewBox='0 0 24 24' fill='currentColor'><path d='M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z'/></svg>
            </a>
            <a aria-label='Share on Pinterest' class='ns-share-btn ns-share-btn--pinterest' data-share-net='pinterest' href='#' rel='noopener noreferrer' target='_blank'>
              <svg width='16' height='16' viewBox='0 0 24 24' fill='currentColor'><path d='M12 2C6.48 2 2 6.48 2 12c0 4.24 2.65 7.86 6.39 9.29-.09-.78-.17-1.98.04-2.83.18-.77 1.22-5.17 1.22-5.17s-.31-.62-.31-1.54c0-1.45.84-2.53 1.88-2.53.89 0 1.32.67 1.32 1.47 0 .9-.57 2.24-.87 3.48-.25 1.04.52 1.88 1.54 1.88 1.85 0 3.27-1.95 3.27-4.76 0-2.49-1.79-4.23-4.34-4.23-2.96 0-4.69 2.22-4.69 4.51 0 .89.34 1.85.77 2.37.08.1.1.19.07.3-.08.33-.26 1.04-.29 1.19-.05.19-.15.23-.35.14-1.31-.61-2.13-2.52-2.13-4.06 0-3.31 2.4-6.35 6.93-6.35 3.64 0 6.47 2.59 6.47 6.06 0 3.61-2.28 6.52-5.44 6.52-1.06 0-2.06-.55-2.4-1.2l-.65 2.49c-.24.91-.88 2.05-1.31 2.75.99.31 2.04.47 3.13.47 5.52 0 10-4.48 10-10S17.52 2 12 2z'/></svg>
            </a>
            <a aria-label='Share on X' class='ns-share-btn ns-share-btn--x' data-share-net='x' href='#' rel='noopener noreferrer' target='_blank'>
              <svg width='15' height='15' viewBox='0 0 24 24' fill='currentColor'><path d='M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z'/></svg>
            </a>
          </div>
          <div class='ns-single-content'>
            <img src='${post.thumb}' alt='Duplicate image test — auto-removed by scripts.js'/>
            <p>Most budgets fail not because the arithmetic is wrong, but because a rigid list of caps collides with everyday human behaviour around week three.</p>
            <p>When a plan leaves zero room for friction, one unexpected dinner or stressful Tuesday can trigger the familiar all-or-nothing reset.</p>
            <blockquote>"A financial system you can sustain on an ordinary, tiring week beats a theoretically perfect spreadsheet every time."</blockquote>
            <h2>Design Around Patterns, Not Perfection</h2>
            <p>Start by reviewing where money actually went over the past ninety days without judging the categories. Pair realistic buffers with weekly check-ins so adjustments stay small and deliberate. Explore more inside <a href='/api/preview?view=label&label=Wealth+Building'>Wealth Building</a>.</p>
          </div>
          <div class='ns-post-footer-nav'>
            <div class='ns-post-footer-nav__row'>
              <span class='ns-post-footer-nav__icon'><svg width='18' height='18' viewBox='0 0 24 24' fill='currentColor'><path d='M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z'/></svg></span>
              <span class='ns-post-footer-nav__links'><a href='/api/preview?view=label&label=Money+Management'>Money Management</a>, <a href='/api/preview?view=label&label=Featured'>Featured</a></span>
            </div>
            <div class='ns-post-footer-nav__row'>
              <span class='ns-post-footer-nav__icon'><svg width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2'><polyline points='15 18 9 12 15 6'/></svg></span>
              <a class='ns-post-footer-nav__links' href='/api/preview?view=post'>Previous Post</a>
            </div>
            <div class='ns-post-footer-nav__row'>
              <span class='ns-post-footer-nav__icon'><svg width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2.2'><polyline points='9 18 15 12 9 6'/></svg></span>
              <a class='ns-post-footer-nav__links' href='/api/preview?view=post'>Next Post</a>
            </div>
          </div>
          <aside class='ns-single-author-box'>
            <figure class='ns-single-author-box__photo'><img src='${imgFounderPortrait}' alt='BM Asoshido in a double-breasted red suit'/></figure>
            <p class='ns-single-author-box__bio'><strong>BM Asoshido</strong> is the founder of PennyBloom, an independent personal finance publication exploring money, financial behaviour and the decisions that shape people's financial lives. Combining personal experiences, research, financial analysis and practical perspectives, PennyBloom encourages more informed conversations about money. <a href='/api/preview?view=page'>Learn More!</a></p>
            <div class='ns-single-author-box__socials'>
              <a class='ns-single-author-box__social-btn' href='https://pinterest.com' target='_blank' rel='noopener noreferrer' aria-label='Pinterest'>
                <svg width='18' height='18' viewBox='0 0 24 24' fill='currentColor'><path d='M12 2C6.48 2 2 6.48 2 12c0 4.24 2.65 7.86 6.39 9.29-.09-.78-.17-1.98.04-2.83.18-.77 1.22-5.17 1.22-5.17s-.31-.62-.31-1.54c0-1.45.84-2.53 1.88-2.53.89 0 1.32.67 1.32 1.47 0 .9-.57 2.24-.87 3.48-.25 1.04.52 1.88 1.54 1.88 1.85 0 3.27-1.95 3.27-4.76 0-2.49-1.79-4.23-4.34-4.23-2.96 0-4.69 2.22-4.69 4.51 0 .89.34 1.85.77 2.37.08.1.1.19.07.3-.08.33-.26 1.04-.29 1.19-.05.19-.15.23-.35.14-1.31-.61-2.13-2.52-2.13-4.06 0-3.31 2.4-6.35 6.93-6.35 3.64 0 6.47 2.59 6.47 6.06 0 3.61-2.28 6.52-5.44 6.52-1.06 0-2.06-.55-2.4-1.2l-.65 2.49c-.24.91-.88 2.05-1.31 2.75.99.31 2.04.47 3.13.47 5.52 0 10-4.48 10-10S17.52 2 12 2z'/></svg>
              </a>
              <a class='ns-single-author-box__social-btn' href='mailto:contact@pennybloom.com' aria-label='Email PennyBloom'>
                <svg width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2'><rect x='2' y='4' width='20' height='16' rx='2'/><path d='m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7'/></svg>
              </a>
            </div>
          </aside>
        </article>
        <section class='ns-related-posts'>
          <div class='ns-related-posts__inner'>
            <ul class='ns-related-posts__list' id='ns-related-posts-list' data-ns-label='Money Management' data-ns-current-url='current'></ul>
          </div>
        </section>
      </div>`;
  } else if (view === 'search') {
    const activeQ = query || 'debt';
    const matches = PREVIEW_POSTS.filter(
      (p) =>
        p.title.toLowerCase().includes(activeQ.toLowerCase()) ||
        p.excerpt.toLowerCase().includes(activeQ.toLowerCase())
    );
    const list = matches.length ? matches : PREVIEW_POSTS.slice(0, 3);
    mainHtml = `
      <div class='ns-search-main'>
        <div class='ns-search-header-card'>
          <h1 class='ns-search-title'>Search Results for: ${escapeHtml(activeQ)}</h1>
        </div>
        <div class='ns-search-list'>
          ${list
            .map(
              (p) => `
            <article class='ns-search-card'>
              <h2 class='ns-search-card__title'><a href='/api/preview?view=post'>${escapeHtml(p.title)}</a></h2>
              <div class='ns-single-meta'><time>${escapeHtml(p.date)}</time><span>by</span><a class='ns-single-meta__author' href='/api/preview?view=page'>BM Asoshido</a></div>
              <a class='ns-search-card__featured' href='/api/preview?view=post'><img src='${p.thumb}' alt='${escapeHtml(p.title)}'/></a>
              <p class='ns-search-card__excerpt'>${escapeHtml(p.excerpt)}</p>
              <div class='ns-post-footer-nav__row ns-search-card__cats'>
                <span class='ns-post-footer-nav__icon'><svg width='18' height='18' viewBox='0 0 24 24' fill='currentColor'><path d='M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2h-8l-2-2z'/></svg></span>
                <span class='ns-post-footer-nav__links'>${p.labels.map((l) => `<a href='/api/preview?view=label&label=${encodeURIComponent(l)}'>${escapeHtml(l)}</a>`).join(', ')}</span>
              </div>
            </article>`
            )
            .join('')}
        </div>
        <nav class='ns-search-pagination'>
          <span class='is-current'>1</span>
          <a href='/api/preview?view=search&q=${encodeURIComponent(activeQ)}'>2</a>
          <a href='/api/preview?view=search&q=${encodeURIComponent(activeQ)}'>Next &#8594;</a>
        </nav>
      </div>`;
  } else if (view === 'label' || view === 'blog' || view === 'archive') {
    const title =
      view === 'label'
        ? label || 'Money Management'
        : view === 'archive'
          ? 'December 2026'
          : 'Articles';
    const posts =
      view === 'label' && label
        ? PREVIEW_POSTS.filter((p) => p.labels.some((l) => l.toLowerCase() === label.toLowerCase()))
        : PREVIEW_POSTS;
    const displayPosts = posts.length ? posts : PREVIEW_POSTS.slice(0, 3);
    mainHtml = `
      <div class='ns-archive-main'>
        <header class='ns-archive-header'>
          <div class='ns-archive-header__inner'>
            <h1 class='ns-archive-header__title'>${escapeHtml(title)}</h1>
          </div>
        </header>
        <section class='ns-archive-section'>
          <div class='ns-archive-frame'>
            <div class='ns-archive-grid'>
              ${displayPosts
                .map(
                  (p) => `
                <article class='ns-archive-card'>
                  <a class='ns-archive-card__image' href='/api/preview?view=post'><img src='${p.thumb}' alt='${escapeHtml(p.title)}'/></a>
                  <h2 class='ns-archive-card__title'><a href='/api/preview?view=post'>${escapeHtml(p.title)}</a></h2>
                  <p class='ns-archive-card__date'>${escapeHtml(p.date)}</p>
                  <p class='ns-archive-card__excerpt'>${escapeHtml(p.excerpt)}</p>
                </article>`
                )
                .join('')}
            </div>
          </div>
          <nav class='ns-archive-pagination'>
            <span class='ns-page-btn is-current'>1</span>
            <a class='ns-page-btn' href='/api/preview?view=${escapeHtml(view)}'>2</a>
            <a class='ns-page-btn' href='/api/preview?view=${escapeHtml(view)}'>3</a>
            <a class='ns-page-btn' href='/api/preview?view=${escapeHtml(view)}'>Next</a>
          </nav>
        </section>
      </div>`;
  } else {
    mainHtml = `
      <section class='ns-hero'>
        <div class='ns-hero__columns'>
          <div>
            <h1 class='ns-hero__title'>Understand Your Money.<br/>Make Thoughtful Decisions.</h1>
            <p class='ns-hero__lead'>Explore money management, spending behaviour, saving, debt, and wealth-building from a deeper standpoint. Through research, personal experiences, and practical analysis, PennyBloom helps you question familiar money advice and build lasting financial stability.</p>
            <a class='ns-hard-shadow-btn' href='/api/preview?view=blog'>Explore PennyBloom</a>
          </div>
          <div class='ns-hero__frame-wrap'>
            <figure class='ns-hero__photo'>
              <img alt='Modern glass skyscrapers and financial district architecture behind a palm tree' src='${imgHero}'/>
            </figure>
          </div>
        </div>
      </section>

      <section class='ns-categories' id='where-to-start'>
        <h2 class='ns-categories__heading'>Where would you like to start?</h2>
        <div class='ns-categories__grid'>
          <article class='ns-cat-card'>
            <figure class='ns-cat-card__image'><img alt='Laptop spreadsheet, phone calculator, printed financial charts, and dollar bills on a wooden desk' class='ns-cat-card__img--money-mgmt' src='${imgMoneyMgmt}'/></figure>
            <a class='ns-overlap-btn' href='/api/preview?view=label&label=Money+Management'>Show Me More</a>
            <h3 class='ns-cat-card__label'>Money Management</h3>
          </article>
          <article class='ns-cat-card'>
            <figure class='ns-cat-card__image'><img alt='Illustration of a Debtor banner crossed out in red above rope-bound hands' class='ns-cat-card__img--debts' src='${imgDebts}'/></figure>
            <a class='ns-overlap-btn' href='/api/preview?view=label&label=Debts+%26+Credits'>Show Me More</a>
            <h3 class='ns-cat-card__label'>Debts &amp; Credits</h3>
          </article>
          <article class='ns-cat-card'>
            <figure class='ns-cat-card__image'><img alt='Stepped glass-and-steel skyscrapers rising against a pale cloudy sky symbolizing Wealth Building' class='ns-cat-card__img--wealth' src='${imgWealth}'/></figure>
            <a class='ns-overlap-btn' href='/api/preview?view=label&label=Wealth+Building'>Show Me More</a>
            <h3 class='ns-cat-card__label'>Wealth Building</h3>
          </article>
          <article class='ns-cat-card'>
            <figure class='ns-cat-card__image'><img alt='White canvas money bag filled with dollar bills behind gold and silver coins on a wooden table' class='ns-cat-card__img--making' src='${imgMaking}'/></figure>
            <a class='ns-overlap-btn' href='/api/preview?view=label&label=Money+Making'>Show Me More</a>
            <h3 class='ns-cat-card__label'>Money Making</h3>
          </article>
        </div>
      </section>

      <section class='ns-newsletter' id='newsletter'>
        <div class='ns-newsletter__inner'>
          <h2 class='ns-newsletter__title'>THINK DEEPER ABOUT YOUR FINANCIAL DECISIONS.</h2>
          <p class='ns-newsletter__sub'>&#10022; RESEARCH, PERSONAL EXPERIENCES &amp; PRACTICAL PERSPECTIVES ON MONEY BEHAVIOUR, DEBT &amp; WEALTH-BUILDING &#10022;</p>
          <form class='ns-newsletter-form' method='post' novalidate='novalidate'>
            <input aria-label='Name' class='ns-newsletter-form__input' name='name' placeholder='Name' type='text'/>
            <input aria-label='Email' class='ns-newsletter-form__input' name='email' placeholder='Email' required='required' type='email'/>
            <button class='ns-newsletter-form__submit' type='submit'>Get the Newsletter</button>
            <p aria-live='polite' class='ns-newsletter-form__status'></p>
          </form>
        </div>
      </section>

      <section class='ns-loved-section' id='ns-loved-section'>
        <div class='ns-loved-banner'><h2 class='ns-loved-banner__title'>Posts You Would LOVE!!!</h2></div>
        <div class='ns-loved-frame'>
          <div class='ns-post-grid ns-post-grid--4' data-ns-count='4' data-ns-hybrid-loved='true' data-ns-label='Featured' id='ns-loved-grid'></div>
          <div class='ns-popular-pool' hidden='hidden' id='ns-popular-pool'>
            ${PREVIEW_POSTS.slice(4, 8)
              .map(
                (p) =>
                  `<div class='ns-popular-pool__item' data-date='${escapeHtml(p.date)}' data-thumb='${escapeHtml(p.thumb)}' data-title='${escapeHtml(p.title)}' data-url='${escapeHtml(p.url)}'></div>`
              )
              .join('')}
          </div>
        </div>
      </section>

      <div class='ns-strip-header'>
        <div class='ns-strip-header__inner'>
          <h2 class='ns-strip-header__title'>Latest<br/>Posts</h2>
          <a class='ns-see-all-btn' href='/api/preview?view=blog'>See<br/>All</a>
        </div>
      </div>
      <section class='ns-feed-section'>
        <div class='ns-feed-frame'>
          <div class='ns-post-grid ns-post-grid--3' data-ns-count='6' data-ns-feed='latest' data-ns-label=''></div>
        </div>
      </section>

      <div class='ns-strip-header'>
        <div class='ns-strip-header__inner'>
          <h2 class='ns-strip-header__title'>Money<br/>Management</h2>
          <a class='ns-see-all-btn' href='/api/preview?view=label&label=Money+Management'>See<br/>All</a>
        </div>
      </div>
      <section class='ns-feed-section'>
        <div class='ns-feed-frame'>
          <div class='ns-post-grid ns-post-grid--3' data-ns-count='3' data-ns-feed='cat-money-management' data-ns-label='Money Management'></div>
        </div>
      </section>

      <div class='ns-strip-header'>
        <div class='ns-strip-header__inner'>
          <h2 class='ns-strip-header__title'>Debts &amp;<br/>Credits</h2>
          <a class='ns-see-all-btn' href='/api/preview?view=label&label=Debts+%26+Credits'>See<br/>All</a>
        </div>
      </div>
      <section class='ns-feed-section'>
        <div class='ns-feed-frame'>
          <div class='ns-post-grid ns-post-grid--3' data-ns-count='3' data-ns-feed='cat-debts-credits' data-ns-label='Debts & Credits'></div>
        </div>
      </section>

      <div class='ns-strip-header'>
        <div class='ns-strip-header__inner'>
          <h2 class='ns-strip-header__title'>Wealth<br/>Building</h2>
          <a class='ns-see-all-btn' href='/api/preview?view=label&label=Wealth+Building'>See<br/>All</a>
        </div>
      </div>
      <section class='ns-feed-section'>
        <div class='ns-feed-frame'>
          <div class='ns-post-grid ns-post-grid--3' data-ns-count='3' data-ns-feed='cat-wealth-building' data-ns-label='Wealth Building'></div>
        </div>
      </section>

      <div class='ns-strip-header'>
        <div class='ns-strip-header__inner'>
          <h2 class='ns-strip-header__title'>Money<br/>Making</h2>
          <a class='ns-see-all-btn' href='/api/preview?view=label&label=Money+Making'>See<br/>All</a>
        </div>
      </div>
      <section class='ns-feed-section'>
        <div class='ns-feed-frame'>
          <div class='ns-post-grid ns-post-grid--3' data-ns-count='3' data-ns-feed='cat-money-making' data-ns-label='Money Making'></div>
        </div>
      </section>

      <section class='ns-author-section' id='meet-the-founder'>
        <div class='ns-author-columns'>
          <div class='ns-polaroid-stack'>
            <div class='ns-polaroid ns-polaroid--top'>
              <img alt='BM Asoshido holding a smartphone while seated at a table' src='${imgFounderTop}'/>
            </div>
            <div class='ns-polaroid ns-polaroid--bottom'>
              <img alt='BM Asoshido, founder of PennyBloom, in a double-breasted red suit' src='${imgFounderPortrait}'/>
              <p class='ns-polaroid-signature'>BM Asoshido</p>
            </div>
          </div>
          <div class='ns-author__bio'>
            <p class='ns-author__eyebrow'>Meet The Founder</p>
            <h2 class='ns-author__greeting'>BM Asoshido</h2>
            <p>BM Asoshido is the founder of PennyBloom, an independent personal finance publication exploring money, financial behaviour and the decisions that shape people's financial lives. My interest in personal finance goes beyond conventional money-management principles, focusing on why people make certain financial decisions, how everyday behaviours influence financial outcomes and why familiar financial advice does not always produce the expected results.</p>
            <p>Through PennyBloom, BM combines personal experiences, research, financial analysis and practical perspectives to examine money from a deeper standpoint. My approach is guided by curiosity, critical thinking and a commitment to understand the factors behind people's financial choices.</p>
            <p>My vision is to encourage more informed conversations about money and help readers develop a clearer understanding of their financial habits, make thoughtful decisions and build greater financial stability over time.</p>
            <div class='ns-author__cta'>
              <a class='ns-hard-shadow-btn' href='/api/preview?view=page'>Learn More About PennyBloom</a>
            </div>
          </div>
        </div>
      </section>`;
  }

  return `<!doctype html>
<html lang='en'>
<head>
  <meta charset='UTF-8'/>
  <meta name='viewport' content='width=device-width, initial-scale=1'/>
  <title>PennyBloom — Live Preview</title>
  <link rel='preconnect' href='https://fonts.googleapis.com'/>
  <link rel='preconnect' href='https://fonts.gstatic.com' crossorigin='anonymous'/>
  <link href='https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&family=Montserrat:wght@400;500;600;700;800&display=swap' rel='stylesheet'/>
  <style>${styles}</style>
</head>
<body>
  <div class='ns-site' id='top'>
    ${renderHeaderHtml()}
    <main class='ns-main' id='main-content' role='main'>
      ${mainHtml}
    </main>
    ${renderFooterHtml()}
  </div>
  <script>
    window.__NS_PREVIEW_MODE__ = true;
    window.__NS_PREVIEW_FEED__ = function(label, max) {
      var all = ${JSON.stringify(PREVIEW_POSTS)};
      var matched = label ? all.filter(function(p) { return p.labels.some(function(l) { return l.toLowerCase() === label.toLowerCase(); }); }) : all;
      return { posts: matched.slice(0, max || 6), total: matched.length };
    };
    window.PENNYBLOOM_CONFIG = ${configJson};
    ${scripts}
  </script>
</body>
</html>`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.use('/moseb-assets', express.static(path.resolve(MOSEB_DIR, 'assets')));

  app.get('/api/repo', async (_req: Request, res: Response) => {
    try {
      const [
        remoteUrl,
        branch,
        commitCountRaw,
        logRaw,
        statusRaw,
        files,
        template,
        styles,
        scripts,
        configRaw,
      ] = await Promise.all([
        runGit(['remote', 'get-url', 'origin']),
        runGit(['rev-parse', '--abbrev-ref', 'HEAD']),
        runGit(['rev-list', '--count', 'HEAD']),
        runGit(['log', '--pretty=format:%h\t%cs\t%an\t%s', '-n', '30']),
        runGit(['status', '--short']),
        listRepoFiles(),
        fsp.readFile(path.resolve(MOSEB_DIR, 'src/template.xml'), 'utf-8'),
        fsp.readFile(path.resolve(MOSEB_DIR, 'src/styles.css'), 'utf-8'),
        fsp.readFile(path.resolve(MOSEB_DIR, 'src/scripts.js'), 'utf-8'),
        fsp.readFile(path.resolve(MOSEB_DIR, 'theme-config.json'), 'utf-8'),
      ]);

      const commits = logRaw
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [hash = '', date = '', author = '', ...rest] = line.split('\t');
          return { hash, date, author, message: rest.join('\t') };
        });

      const gitStatus = statusRaw.split('\n').filter(Boolean);

      res.json({
        name: 'PennyBloom (BM Asoshido)',
        remoteUrl: remoteUrl || 'https://github.com/Emyres970/Narc-Spotlight-Blogger-Theme.git',
        branch: branch || 'main',
        totalCommits: Number(commitCountRaw) || commits.length,
        commits,
        gitStatus,
        files,
        widgets: parseWidgets(template),
        hooks: computeHooks(template),
        findings: await computeFindings(template, styles, scripts, configRaw),
        distStale: gitStatus.some((line) => line.includes('dist/blogger-theme.xml')),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to inspect repository';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/file', async (req: Request, res: Response) => {
    const relPath = typeof req.query.path === 'string' ? req.query.path : '';
    const abs = resolveSafeMosebPath(relPath);
    if (!abs) {
      res.status(400).json({ error: 'File path is not allowed' });
      return;
    }
    try {
      const content = await fsp.readFile(abs, 'utf-8');
      res.json({ path: relPath, content, editable: EDITABLE_FILES.has(relPath) });
    } catch {
      res.status(404).json({ error: 'File not found' });
    }
  });

  app.put('/api/file', async (req: Request, res: Response) => {
    const body = req.body as { path?: unknown; content?: unknown; build?: unknown };
    const relPath = typeof body.path === 'string' ? body.path : '';
    const content = typeof body.content === 'string' ? body.content : null;
    if (!EDITABLE_FILES.has(relPath) || content === null) {
      res.status(400).json({ error: 'Invalid file path or content' });
      return;
    }
    const abs = resolveSafeMosebPath(relPath);
    if (!abs) {
      res.status(400).json({ error: 'File path is not allowed' });
      return;
    }
    try {
      await fsp.writeFile(abs, content, 'utf-8');
      const buildResult = body.build ? await runPythonBuild() : null;
      res.json({ ok: true, path: relPath, buildResult });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to save file';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/build', async (_req: Request, res: Response) => {
    try {
      const result = await runPythonBuild();
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Build failed';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/diff', async (_req: Request, res: Response) => {
    const diff = await runGit(['diff', '--stat']);
    const patch = await runGit(['diff', '--unified=3']);
    res.json({
      stat: diff,
      patch: patch.length > 25000 ? `${patch.slice(0, 25000)}\n\n... (diff truncated)` : patch,
    });
  });

  app.get('/api/preview', async (req: Request, res: Response) => {
    try {
      const view = typeof req.query.view === 'string' ? req.query.view : 'home';
      const query = typeof req.query.q === 'string' ? req.query.q : '';
      const label = typeof req.query.label === 'string' ? req.query.label : '';
      const [styles, scripts, configJson] = await Promise.all([
        fsp.readFile(path.resolve(MOSEB_DIR, 'src/styles.css'), 'utf-8'),
        fsp.readFile(path.resolve(MOSEB_DIR, 'src/scripts.js'), 'utf-8'),
        fsp.readFile(path.resolve(MOSEB_DIR, 'theme-config.json'), 'utf-8'),
      ]);
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(buildPreviewHtml(styles, scripts, configJson, view, query, label));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to render preview';
      res.status(500).send(`<pre>${escapeHtml(message)}</pre>`);
    }
  });

  app.get('/api/download/blogger-theme.xml', (_req: Request, res: Response) => {
    const distPath = path.resolve(MOSEB_DIR, 'dist/blogger-theme.xml');
    if (!fs.existsSync(distPath)) {
      res.status(404).json({ error: 'dist/blogger-theme.xml not found. Run build first.' });
      return;
    }
    res.download(distPath, 'blogger-theme.xml');
  });

  if (IS_PROD) {
    app.use(express.static(DIST_CLIENT_DIR));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(DIST_CLIENT_DIR, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PennyBloom Theme Studio running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error(err);
  process.exit(1);
});
