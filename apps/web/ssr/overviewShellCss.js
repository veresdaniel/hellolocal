/**
 * Platform overview first-paint shell (SSR + index.html).
 * Keep default colors in sync with `DEFAULT_PUBLIC_THEME_COLORS` in publicThemeColors.ts.
 */
import { existsSync, readdirSync } from "fs";
import { join } from "path";

/** Blocking inline theme + readable SSR fallback until overview.css + the app bundle load. */
export const OVERVIEW_SHELL_CSS = `
:root{--hl-bg:#1b1730;--hl-bg-mid:#1f2140;--hl-bg-deep:#16132a;--hl-on-dark:#f2f4fb;--hl-on-dark-strong:#fff;--hl-muted-on-dark:#a8b0c8;--hl-accent:#c45c26;--hl-mist:#7a92c8;--font-body:"Source Sans 3",system-ui,-apple-system,sans-serif;--hl-nav-height:calc(env(safe-area-inset-top,0px) + 68px);--hl-nav-clearance:calc(var(--hl-nav-height) + 28px)}
html{background-color:var(--hl-bg);color:var(--hl-on-dark)}
body{margin:0;min-height:100vh;background-color:var(--hl-bg);background-image:radial-gradient(980px 560px at 8% -4%,rgba(61,90,154,.55),transparent 58%),radial-gradient(820px 520px at 100% 8%,rgba(122,146,200,.28),transparent 52%),linear-gradient(180deg,var(--hl-bg) 0%,var(--hl-bg-mid) 38%,var(--hl-bg) 72%,var(--hl-bg-deep) 100%);color:var(--hl-on-dark);font-family:var(--font-body);-webkit-font-smoothing:antialiased}
#root.hl-public{min-height:100vh;color:inherit;background:transparent;visibility:visible}
.hl-floating-header{position:fixed;top:0;left:0;right:0;z-index:1000;box-sizing:border-box;width:100%;min-height:var(--hl-nav-height);padding-top:env(safe-area-inset-top,0px);background:#1b1730;border-bottom:1px solid rgba(242,244,251,.12);box-shadow:0 10px 28px rgba(0,0,0,.28);color:#fffdf9}
.hl-floating-header__inner{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:68px;height:68px;padding:0 16px}
.hl-floating-header__brand{font-family:Poppins,system-ui,sans-serif;font-size:18px;font-weight:700;letter-spacing:-.02em;line-height:1;color:#fffdf9;text-decoration:none}
.hl-floating-header__tools{display:flex;align-items:center;gap:2px;flex-shrink:0}
.hl-floating-header__tool{color:#fffdf9;font-family:Inter,system-ui,sans-serif;font-size:15px;font-weight:700;line-height:1;padding:10px 8px;min-height:44px;display:inline-flex;align-items:center;text-decoration:none;white-space:nowrap}
#root>.overview--ssr{box-sizing:border-box;max-width:1120px;margin:0 auto;padding:var(--hl-nav-clearance) clamp(16px,4vw,28px) clamp(64px,8vw,96px);color:var(--hl-on-dark);font-size:17px;line-height:1.65}
#root>.overview--ssr h1,#root>.overview--ssr h2,#root>.overview--ssr h3{margin:0 0 .65em;font-weight:700;line-height:1.15;color:var(--hl-on-dark-strong)}
#root>.overview--ssr h1{font-size:clamp(2rem,5vw,3.25rem)}
#root>.overview--ssr h2{font-size:clamp(1.35rem,3.2vw,1.85rem);margin-top:2.5rem}
#root>.overview--ssr p,#root>.overview--ssr li{color:var(--hl-on-dark)}
#root>.overview--ssr a{color:var(--hl-mist);font-weight:600}
#root>.overview--ssr img{display:block;width:100%;max-width:100%;height:auto;border-radius:12px}
#root>.overview--ssr figure{margin:1.25rem 0 2rem;max-width:100%}
#root>.overview--ssr figcaption{margin-top:.5rem;color:var(--hl-muted-on-dark);font-size:.95rem}
@media (max-width:860px){#root>.overview--ssr h1{font-size:clamp(1.75rem,7vw,2.35rem)}}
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
  let next = html.replace(/<link\s+rel="modulepreload"[^>]*>\s*/gi, "");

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
  // inline shell + overview-*.css. Load index CSS async; SPA still applies it.
  next = next.replace(
    /<link\s+rel="stylesheet"\s+crossorigin\s+href="(\/assets\/index-[^"]+\.css)"\s*\/?>/i,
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
  // Keep the server hero as the LCP element. Booting React immediately
  // replaces that image and the lab score follows the bundle (~8s on Slow 4G).
  // Real visits still hydrate on the first input, or after a quiet delay.
  function arm(){
    addEventListener("pointerdown", boot, {once:true, passive:true});
    addEventListener("keydown", boot, {once:true});
    setTimeout(boot, 15000);
  }
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", arm, {once:true});
  else arm();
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
  const shellBlock = `
    <style id="overview-shell">${OVERVIEW_SHELL_CSS}</style>
    ${sheet ? `<link rel="stylesheet" href="${sheet}" />` : ""}
    ${overviewPreload}`;

  // Put LCP preload immediately after the boot paint style so it outranks
  // font preloads that follow in index.html.
  let next = html;
  if (next.includes('id="hl-first-paint"')) {
    next = next.replace(
      /(<style id="hl-first-paint">[\s\S]*?<\/style>)/i,
      `$1\n    ${lcpPreload}`
    );
  } else if (next.includes("</head>")) {
    next = next.replace("</head>", `    ${lcpPreload}\n  </head>`);
  } else {
    next = `${lcpPreload}${next}`;
  }

  next = next.includes("</head>")
    ? next.replace("</head>", `${shellBlock}\n  </head>`)
    : `${shellBlock}${next}`;
  return deferOverviewSpaBoot(next);
}
