/**
 * Platform overview first-paint shell (SSR + index.html).
 * Keep default colors in sync with `DEFAULT_PUBLIC_THEME_COLORS` in publicThemeColors.ts.
 */
import { existsSync, readdirSync } from "fs";
import { join } from "path";

/** Blocking inline theme + readable SSR fallback until overview.css + the app bundle load. */
export const OVERVIEW_SHELL_CSS = `
/* Face must exist on first paint — preload alone cannot apply without @font-face (3→2 line eyebrow swap). */
@font-face{font-family:"Source Sans 3";font-style:normal;font-weight:400 800;font-display:swap;src:url("/fonts/source-sans-3-latin-ext.woff2") format("woff2");unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF}
@font-face{font-family:"Source Sans 3";font-style:normal;font-weight:400 800;font-display:swap;src:url("/fonts/source-sans-3-latin.woff2") format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
:root{--hl-bg:#1b1730;--hl-bg-mid:#1f2140;--hl-bg-deep:#16132a;--hl-on-dark:#f2f4fb;--hl-on-dark-strong:#fff;--hl-muted-on-dark:#a8b0c8;--hl-accent:#c45c26;--hl-mist:#7a92c8;--hl-blue:#3d5a9a;--hl-on-blue:#fff;--hl-card:#fffdf9;--hl-ink:#1b1730;--hl-muted:#665d78;--hl-line-on-card:rgba(27,23,48,.1);--hl-radius-card:16px;--hl-card-pad:clamp(16px,2vw,24px);--hl-card-pad-block:clamp(16px,1.5vw,20px);--hl-card-pad-inline:clamp(16px,2vw,24px);--hl-card-gap:14px;--hl-card-shadow:0 18px 40px rgba(0,0,0,.28),0 1px 0 rgba(255,255,255,.55) inset;--font-body:"Source Sans 3",system-ui,-apple-system,sans-serif;--font-heading:"Source Sans 3",system-ui,-apple-system,sans-serif;--hl-nav-height:calc(env(safe-area-inset-top,0px) + 10px + 68px);--hl-nav-clearance:calc(var(--hl-nav-height) + 16px)}
html{background-color:var(--hl-bg);color:var(--hl-on-dark)}
body{margin:0;min-height:100vh;background-color:var(--hl-bg);background-image:radial-gradient(980px 560px at 8% -4%,rgba(61,90,154,.55),transparent 58%),radial-gradient(820px 520px at 100% 8%,rgba(122,146,200,.28),transparent 52%),linear-gradient(180deg,var(--hl-bg) 0%,var(--hl-bg-mid) 38%,var(--hl-bg) 72%,var(--hl-bg-deep) 100%);color:var(--hl-on-dark);font-family:var(--font-body);-webkit-font-smoothing:antialiased}
#root.hl-public{min-height:100vh;color:inherit;background:transparent;visibility:visible}
.hl-floating-header{position:fixed;top:0;left:0;right:0;z-index:1000;box-sizing:border-box;display:flex;flex-direction:column;width:100%;height:var(--hl-nav-height);min-height:var(--hl-nav-height);padding-top:calc(env(safe-area-inset-top,0px) + 10px);background:#1b1730;border-bottom:1px solid rgba(242,244,251,.12);box-shadow:0 10px 28px rgba(0,0,0,.28);color:#fffdf9}
.hl-floating-header__inner{box-sizing:border-box;display:flex;flex:1 1 auto;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:0;height:auto;padding:0 8px 0 16px}
.hl-floating-header__brand{font-family:Poppins,system-ui,sans-serif;font-size:18px;font-weight:700;letter-spacing:-.02em;line-height:1;color:#fffdf9;text-decoration:none}
.hl-floating-header__tools{display:flex;align-items:center;gap:2px;flex:0 0 auto;width:auto;max-width:100%}
.hl-floating-header__tool{color:#fffdf9;font-family:Inter,system-ui,sans-serif;font-size:15px;font-weight:700;line-height:1;padding:10px 8px;min-height:44px;display:inline-flex;align-items:center;gap:4px;text-decoration:none;white-space:nowrap;border:0;background:transparent;box-sizing:border-box;flex:0 0 auto;width:auto}
/* Wrapper only — never a growing pill. Trigger chrome lives on .hl-lang-switch__trigger. */
.hl-floating-header__lang{display:inline-flex;flex:0 0 auto;width:auto;max-width:none;align-items:center}
.hl-floating-header__lang .hl-lang-switch{display:inline-flex;flex:0 0 auto;width:auto}
.hl-floating-header__lang .hl-lang-switch__trigger{box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;flex:0 0 auto;width:auto;min-width:0;min-height:36px;height:36px;padding:0 12px;border:1px solid rgba(242,244,251,.28);border-radius:999px;background:rgba(242,244,251,.08);color:#f2f4fb;font-size:13px;font-weight:600;line-height:1}
.hl-floating-header__lang .hl-lang-switch__trigger svg{display:block;flex-shrink:0;width:12px;height:12px;margin:0}
/* Literal pad (safe-area + 10 + 68 + 16) — same formula as overview.css; ignore theme var stomps. */
.overview,.overview.overview--ssr{box-sizing:border-box;position:relative;min-height:100vh;margin:0;padding:calc(env(safe-area-inset-top,0px) + 94px) clamp(16px,4vw,28px) clamp(64px,8vw,96px);color:var(--hl-on-dark);font-size:17px;line-height:1.65}
.overview .overview__wrap,.overview--ssr .overview__wrap{position:relative;z-index:1;max-width:1120px;margin:0 auto}
.overview .overview__hero,.overview--ssr .overview__hero{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(280px,.95fr);gap:clamp(28px,5vw,64px);align-items:start}
.overview .overview__eyebrow,.overview--ssr .overview__eyebrow,.overview .overview__eyebrow p,.overview--ssr .overview__eyebrow p{display:block;box-sizing:border-box;width:100%;max-width:100%;margin:0 0 8px;padding:0;background:none;color:var(--hl-accent);font-family:"Source Sans 3",system-ui,-apple-system,sans-serif;font-size:13px;font-weight:700;letter-spacing:.1em;line-height:1.3;text-transform:uppercase}
.overview .overview__eyebrow p,.overview--ssr .overview__eyebrow p{margin:0}
.overview h1,.overview--ssr h1{margin:0;max-width:11em;font-family:var(--font-heading);font-size:clamp(32px,4vw,52px);font-weight:700;letter-spacing:-.028em;line-height:1.08;color:#fff;text-wrap:balance}
.overview .overview__lead,.overview--ssr .overview__lead{margin:18px 0 0;max-width:34rem;color:var(--hl-muted-on-dark);font-size:17px;line-height:1.55}
.overview .overview__actions,.overview--ssr .overview__actions{display:flex;flex-wrap:wrap;gap:12px;margin-top:28px}
.overview .overview__cta,.overview .overview__ghost,.overview--ssr .overview__cta,.overview--ssr .overview__ghost{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 18px;border-radius:999px;border:1px solid transparent;font-size:16px;font-weight:600;letter-spacing:-.01em;line-height:1.2;text-decoration:none;box-sizing:border-box;transition:transform .4s ease,box-shadow .4s ease,background-color .45s ease,border-color .45s ease,color .45s ease}
.overview .overview__cta,.overview--ssr .overview__cta{background:var(--hl-on-dark-strong,#fff);border-color:var(--hl-on-dark-strong,#fff);color:var(--hl-ink,#1b1730);box-shadow:0 12px 32px rgba(0,0,0,.28)}
.overview .overview__cta:hover,.overview--ssr .overview__cta:hover{background:transparent;border-color:var(--hl-on-dark-strong,#fff);color:var(--hl-on-dark-strong,#fff);box-shadow:none}
.overview .overview__ghost,.overview--ssr .overview__ghost{color:#fff;background:rgba(242,244,251,.08);border-color:rgba(242,244,251,.22)}
.overview .overview__ghost:hover,.overview--ssr .overview__ghost:hover{background:transparent;border-color:var(--hl-on-dark-strong,#fff);color:var(--hl-on-dark-strong,#fff)}
.overview .overview__shot,.overview--ssr .overview__shot{margin:0}
.overview .overview__window,.overview--ssr .overview__window{overflow:hidden;border-radius:16px;background:rgba(27,23,48,.35);border:1px solid rgba(242,244,251,.12)}
.overview .overview__window img,.overview--ssr .overview__window img{display:block;width:100%;height:auto}
.overview .overview__caption,.overview--ssr .overview__caption{margin-top:.5rem;color:var(--hl-muted-on-dark);font-size:.95rem}
.overview h2,.overview h3,.overview--ssr h2,.overview--ssr h3{margin:2.5rem 0 .65em;font-family:var(--font-heading);font-weight:700;line-height:1.15;color:#fff}
/* Orange kicker/eyebrow must sit tight above the heading — never inherit the section 2.5rem gap. */
.overview .overview__kicker+h2,.overview .overview__kicker+h3,.overview--ssr .overview__kicker+h2,.overview--ssr .overview__kicker+h3,.overview .overview__eyebrow+h1,.overview--ssr .overview__eyebrow+h1,.overview .overview-demo__kicker+.overview-demo__title,.overview--ssr .overview-demo__kicker+.overview-demo__title{margin-top:6px}
.overview .overview__kicker,.overview--ssr .overview__kicker{margin:0 0 6px}
.overview h2,.overview--ssr h2{font-size:clamp(1.35rem,3.2vw,1.85rem)}
.overview p,.overview li,.overview--ssr p,.overview--ssr li{color:var(--hl-on-dark)}
.overview a,.overview--ssr a{color:var(--hl-mist);font-weight:600}
/* Cream panels: dark ink — must beat the white h3 / on-dark li rules above. */
.overview .overview__card,.overview .overview__step,.overview .overview__faq article,.overview .overview__difference li,.overview--ssr .overview__card,.overview--ssr .overview__step,.overview--ssr .overview__faq article,.overview--ssr .overview__difference li{display:flex;flex-direction:column;justify-content:flex-start;min-height:0;height:auto;box-sizing:border-box;background:var(--hl-card,#fffdf9);border:1px solid var(--hl-line-on-card,rgba(27,23,48,.1));border-radius:var(--hl-radius-card,16px);padding:var(--hl-card-pad-block,16px) var(--hl-card-pad-inline,16px);color:var(--hl-ink,#1b1730);box-shadow:var(--hl-card-shadow,0 18px 40px rgba(0,0,0,.28),0 1px 0 rgba(255,255,255,.55) inset)}
@media (min-width:861px){.overview .overview__card,.overview .overview__step,.overview .overview__faq article,.overview .overview__difference li,.overview--ssr .overview__card,.overview--ssr .overview__step,.overview--ssr .overview__faq article,.overview--ssr .overview__difference li{min-height:100%}}
.overview .overview__card h3,.overview .overview__step h3,.overview .overview__faq article h3,.overview .overview__difference li h3,.overview--ssr .overview__card h3,.overview--ssr .overview__step h3,.overview--ssr .overview__faq article h3,.overview--ssr .overview__difference li h3{margin:0 0 6px;color:var(--hl-ink,#1b1730)}
.overview .overview__card p,.overview .overview__step p,.overview .overview__faq article p,.overview .overview__difference li p,.overview .overview__card>div,.overview .overview__step>div,.overview--ssr .overview__card p,.overview--ssr .overview__step p,.overview--ssr .overview__faq article p,.overview--ssr .overview__difference li p,.overview--ssr .overview__card>div,.overview--ssr .overview__step>div{margin:0;color:var(--hl-muted,#665d78)}
.overview .overview__more a,.overview .overview__more a:link,.overview .overview__more a:visited,.overview--ssr .overview__more a,.overview--ssr .overview__more a:link,.overview--ssr .overview__more a:visited{color:var(--hl-ink,#1b1730);background:var(--hl-on-dark-strong,#fff);border:1px solid var(--hl-on-dark-strong,#fff);font-weight:700;transition:transform .4s ease,background-color .45s ease,border-color .45s ease,box-shadow .4s ease,color .45s ease}
.overview .overview__more a:hover,.overview--ssr .overview__more a:hover{color:var(--hl-on-dark-strong,#fff);background:transparent;border-color:var(--hl-on-dark-strong,#fff)}
.overview .overview__card .overview__more a,.overview .overview__card .overview__more a:link,.overview .overview__card .overview__more a:visited,.overview--ssr .overview__card .overview__more a,.overview--ssr .overview__card .overview__more a:link,.overview--ssr .overview__card .overview__more a:visited{background:var(--hl-blue,#3d5a9a);border-color:var(--hl-blue,#3d5a9a);color:var(--hl-on-blue,#fff);box-shadow:0 8px 18px rgba(61,90,154,.28)}
.overview .overview__card .overview__more a:hover,.overview--ssr .overview__card .overview__more a:hover{background:transparent;border-color:var(--hl-blue,#3d5a9a);color:var(--hl-blue,#3d5a9a);box-shadow:none}
@media (max-width:860px){.overview .overview__hero,.overview--ssr .overview__hero{grid-template-columns:1fr}.overview h1,.overview--ssr h1{font-size:clamp(1.75rem,7vw,2.35rem)}.overview .overview__actions,.overview--ssr .overview__actions{gap:10px}.overview .overview__cta,.overview .overview__ghost,.overview--ssr .overview__cta,.overview--ssr .overview__ghost{flex:1 1 auto;min-width:max-content;padding:0 14px;font-size:15px;white-space:nowrap}}
`;

let cachedOverviewCssHref = /** @type {string | null | undefined} */ (undefined);

/** Built overview chunk path (prod), or Vite dev source path. */
export function resolveOverviewStylesheetHref(webRoot) {
  if (cachedOverviewCssHref !== undefined) return cachedOverviewCssHref;

  const assetsDir = join(webRoot, "dist", "assets");
  if (existsSync(assetsDir)) {
    try {
      const match = readdirSync(assetsDir).find((file) => /^overview-[A-Za-z0-9_-]+\.css$/.test(file));
      cachedOverviewCssHref = match ? `/assets/${match}` : null;
      return cachedOverviewCssHref;
    } catch {
      cachedOverviewCssHref = null;
      return null;
    }
  }

  const devSheet = join(webRoot, "src", "styles", "overview.css");
  cachedOverviewCssHref = existsSync(devSheet) ? "/src/styles/overview.css" : null;
  return cachedOverviewCssHref;
}

let cachedOverviewPageHref = /** @type {string | null | undefined} */ (undefined);

/** Lazy OverviewPage chunk — modulepreload so SPA remount does not wait on Slow 4G. */
export function resolveOverviewPageHref(webRoot) {
  if (cachedOverviewPageHref !== undefined) return cachedOverviewPageHref;
  const assetsDir = join(webRoot, "dist", "assets");
  if (existsSync(assetsDir)) {
    try {
      const match = readdirSync(assetsDir).find((file) => /^OverviewPage-[A-Za-z0-9_-]+\.js$/.test(file));
      cachedOverviewPageHref = match ? `/assets/${match}` : null;
      return cachedOverviewPageHref;
    } catch {
      cachedOverviewPageHref = null;
      return null;
    }
  }
  cachedOverviewPageHref = null;
  return null;
}

/**
 * Overview first paint only needs Source Sans + shell/overview CSS.
 * Drop SPA vendor preloads, admin Google Fonts, and make the fat index.css
 * non-blocking so the LCP WebP is not stuck behind them on Slow 4G.
 * @param {string} html
 */
export function deferOverviewSpaBoot(html) {
  // Drop vendor modulepreloads that compete with LCP, but keep OverviewPage if present.
  let next = html.replace(/<link\s+rel="modulepreload"[^>]*>\s*/gi, (tag) =>
    /OverviewPage-/i.test(tag) ? tag : ""
  );

  // Admin Inter/Poppins — not used on the SSR overview (Source Sans is self-hosted).
  next = next.replace(
    /<link\s+rel="preconnect"\s+href="https:\/\/fonts\.googleapis\.com"\s*\/?>\s*/gi,
    ""
  );
  next = next.replace(
    /<link\s+rel="preconnect"\s+href="https:\/\/fonts\.gstatic\.com"[^>]*>\s*/gi,
    ""
  );
  next = next.replace(
    /<link\s+rel="preload"\s+as="style"\s+href="https:\/\/fonts\.googleapis\.com\/css2\?[^"]+"[^>]*>\s*/gi,
    ""
  );
  next = next.replace(
    /<noscript>\s*<link\s+href="https:\/\/fonts\.googleapis\.com\/css2\?[^"]+"\s+rel="stylesheet"\s*\/?>\s*<\/noscript>\s*/gi,
    ""
  );

  // Main SPA stylesheet is render-blocking (~12KiB) but overview already has
  // inline shell CSS for nav/hero/map. Load index CSS async; SPA still applies it.
  next = next.replace(
    /<link\s+rel="stylesheet"\s+crossorigin\s+href="(\/assets\/index-[^"]+\.css)"\s*\/?>/i,
    `<link rel="preload" as="style" href="$1" onload="this.onload=null;this.rel='stylesheet'" />
    <noscript><link rel="stylesheet" href="$1" /></noscript>`
  );

  // overview-*.css is also non-critical once #overview-shell is inlined. A blocking
  // sheet here held first paint at navy/purple bg for ~250ms until the chunk arrived.
  next = next.replace(
    /<link\s+rel="stylesheet"\s+href="(\/assets\/overview-[^"]+\.css)"\s*\/?>/i,
    `<link rel="preload" as="style" href="$1" onload="this.onload=null;this.rel='stylesheet'" />
    <noscript><link rel="stylesheet" href="$1" /></noscript>`
  );

  next = next.replace(
    /<script\s+type="module"\s+crossorigin\s+src="(\/assets\/index-[^"]+\.js)"\s*><\/script>/i,
    `<script type="module">
(function(){
  var src="$1";
  var apiOrigin="https://api.hello-local.io";
  var booted=false;
  function warmApi(){
    // CORS fetch needs matching crossorigin preconnect; inject late so PSI
    // does not flag an unused early hint while the LCP WebP settles.
    if(document.querySelector('link[data-hl-api-preconnect]')) return;
    var l=document.createElement("link");
    l.rel="preconnect";
    l.href=apiOrigin;
    l.crossOrigin="";
    l.setAttribute("data-hl-api-preconnect","1");
    document.head.appendChild(l);
  }
  function boot(){
    if(booted) return;
    booted=true;
    warmApi();
    var s=document.createElement("script");
    s.type="module";
    s.crossOrigin="";
    s.src=src;
    document.body.appendChild(s);
  }
  // Boot immediately: SSR already paints nav+hero+map via inline shell CSS.
  // Idle/timeout deferral left ~250–500ms of navy-only first paint while the
  // chunk waited, then everything popped at once.
  boot();
})();
</script>`
  );
  return next;
}

/**
 * @param {string} html
 * @param {string} webRoot apps/web directory (dirname of server.js)
 */
export function injectOverviewShellHead(html, webRoot) {
  const sheet = resolveOverviewStylesheetHref(webRoot);
  const overviewPage = resolveOverviewPageHref(webRoot);
  // Prefer 480 as preload href — PSI mobile (~412px) selects that candidate.
  const lcpPreload = `<link rel="preload" as="image" href="/marketing/map-szeged-480.webp" type="image/webp" imagesrcset="/marketing/map-szeged-480.webp 480w, /marketing/map-szeged-720.webp 720w" imagesizes="(max-width: 860px) 100vw, 36vw" fetchpriority="high" />`;
  const overviewPreload = overviewPage
    ? `<link rel="modulepreload" crossorigin href="${overviewPage}" />`
    : "";
  // Inline shell covers nav/hero/map first paint. Extra overview CSS loads async
  // (see deferOverviewSpaBoot) so it cannot block that paint.
  const overviewSheet = sheet
    ? `<link rel="preload" as="style" href="${sheet}" onload="this.onload=null;this.rel='stylesheet'" />
    <noscript><link rel="stylesheet" href="${sheet}" /></noscript>`
    : "";
  const shellBlock = `
    <style id="overview-shell">${OVERVIEW_SHELL_CSS}</style>
    ${overviewSheet}
    ${overviewPreload}`;

  // LCP image + Source Sans faces before other head work so eyebrow metrics
  // match hydrated SPA (preload alone is useless without shell @font-face).
  const fontPreloads = `
    <link rel="preload" href="/fonts/source-sans-3-latin-ext.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/fonts/source-sans-3-latin.woff2" as="font" type="font/woff2" crossorigin />`;
  let next = html;
  if (next.includes('id="hl-first-paint"')) {
    next = next.replace(
      /(<style id="hl-first-paint">[\s\S]*?<\/style>)/i,
      `$1\n    ${lcpPreload}\n    ${fontPreloads}`
    );
  } else if (next.includes("</head>")) {
    next = next.replace("</head>", `    ${lcpPreload}\n    ${fontPreloads}\n  </head>`);
  } else {
    next = `${lcpPreload}${fontPreloads}${next}`;
  }

  next = next.includes("</head>")
    ? next.replace("</head>", `${shellBlock}\n  </head>`)
    : `${shellBlock}${next}`;
  return deferOverviewSpaBoot(next);
}
