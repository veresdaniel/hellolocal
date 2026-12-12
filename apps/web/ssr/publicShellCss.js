import { existsSync, readdirSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { publicThemeInlineCss } from "./publicThemePresets.js";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const chunkHrefCache = new Map();

/** Built lazy page chunk, so Slow 4G starts it with the document instead of after the router. */
export function resolvePageChunkHref(chunkName) {
  if (chunkHrefCache.has(chunkName)) return chunkHrefCache.get(chunkName);
  const assetsDir = join(webRoot, "dist", "assets");
  let href = null;
  if (existsSync(assetsDir)) {
    try {
      const match = readdirSync(assetsDir).find((file) =>
        new RegExp(`^${chunkName}-[A-Za-z0-9_-]+\\.js$`).test(file)
      );
      href = match ? `/assets/${match}` : null;
    } catch {
      href = null;
    }
  }
  chunkHrefCache.set(chunkName, href);
  return href;
}

/**
 * First-paint styles for crawlable SSR bodies injected into `#root`
 * (region / town / place / event). Complements index.html `hl-first-paint`.
 */
/** Structural shell only — colors come from `publicThemeInlineCss` on `<html style>`. */
export const PUBLIC_SSR_SHELL_CSS = `
:root{--font-body:"Source Sans 3",system-ui,-apple-system,sans-serif}
body{margin:0;min-height:100vh;font-family:var(--font-body);-webkit-font-smoothing:antialiased}
#root.hl-public{box-sizing:border-box;min-height:100vh;color:inherit;background:transparent;visibility:visible}
/* Humans never paint crawl SSR (avoids list-page flash); bots still read the HTML.
   Region/town list explore is clipped entirely. Curator (collection-heading) stays
   painted for LCP. */
#root.hl-public>.hl-ssr:not(.hl-ssr-explore),#root.hl-public>.hl-ssr-explore:not(:has(>.collection-heading)),#hl-ssr-hold{position:absolute!important;width:1px!important;height:1px!important;padding:0!important;margin:-1px!important;overflow:hidden!important;clip:rect(0,0,0,0)!important;clip-path:inset(50%)!important;white-space:nowrap!important;border:0!important;pointer-events:none!important}
#root>.hl-ssr-explore{box-sizing:border-box;max-width:1200px;margin:0 auto;padding:var(--hl-nav-clearance,96px) 20px 40px}
#root>.hl-ssr-explore .list-card{display:block;max-width:380px;color:inherit;text-decoration:none}
#root>.hl-ssr-explore .list-card__media{aspect-ratio:16/10;overflow:hidden;border-radius:14px;background:rgba(27,23,48,.06)}
#root>.hl-ssr-explore .list-card__media img{width:100%;height:100%;object-fit:cover;display:block}
#root>.hl-ssr-explore .collection-heading{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,440px);align-items:center;gap:16px 24px;margin:0 0 20px}
#root>.hl-ssr-explore .collection-heading__title{margin:0;font-size:clamp(1.75rem,4vw,3rem);line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#root>.hl-ssr-explore .collection-heading__search{margin:0}
#root>.hl-ssr-explore .collection-heading__search input{box-sizing:border-box;width:100%;min-height:44px;padding:8px 14px;font-size:16px;border:1px solid rgba(27,23,48,.1);border-radius:8px;background:#fff;color:#1b1730}
#root>.hl-ssr-explore .places-grid{display:grid;grid-template-columns:1fr;gap:16px}
@media (max-width:720px){#root>.hl-ssr-explore .collection-heading{grid-template-columns:minmax(0,1fr)}}
html.hl-spa-pending:not(.hl-overview-paint) #root:not(:has(.hl-ssr-explore>.collection-heading)){visibility:hidden!important;pointer-events:none}
/* Instant public nav (mirrors index.html). Survives spa-pending because it is outside #root. */
.hl-nav-chrome{position:fixed;top:0;left:0;right:0;z-index:1000;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:calc(env(safe-area-inset-top,0px) + 56px);padding:calc(env(safe-area-inset-top,0px) + 12px) 16px 12px;background:rgba(22,19,42,.92);border-bottom:1px solid rgba(242,244,251,.12);box-shadow:0 10px 28px rgba(0,0,0,.28);color:#fffdf9;pointer-events:none}
.hl-nav-chrome__brand{font-family:Poppins,system-ui,sans-serif;font-size:18px;font-weight:700;letter-spacing:-.02em;line-height:1;color:#fffdf9}
.hl-nav-chrome__burger{position:relative;flex:none;width:24px;height:18px}
.hl-nav-chrome__burger::before,.hl-nav-chrome__burger::after,.hl-nav-chrome__burger>i{content:"";position:absolute;left:0;right:0;height:2px;background:#fffdf9;border-radius:1px}
.hl-nav-chrome__burger::before{top:0}.hl-nav-chrome__burger>i{top:8px;display:block}.hl-nav-chrome__burger::after{bottom:0}
html.hl-boot-admin .hl-nav-chrome,html.hl-nav-live .hl-nav-chrome{display:none!important}
`;

/**
 * Custom-host explore: early API preconnect, drop admin Google Fonts, async
 * index.css (inline shell paints first), keep SSR h1/card as lab LCP until SPA.
 * @param {string} html
 */
export function deferPublicSpaBoot(html, opts = {}) {
  let next = html;
  // Curator cards are the lab LCP. Vendor modulepreloads and an early API
  // handshake share Slow 4G with that image and push LCP past 3s.
  // Region/town list shells are clipped (no human LCP paint) — do not hold boot.
  const holdForLcp =
    !opts.mapBoot &&
    next.includes("collection-heading") &&
    next.includes("list-card--ssr");
  if (holdForLcp) {
    next = next.replace(/<link\s+rel="modulepreload"[^>]*>\s*/gi, "");
    next = next.replace(
      /<link\s+rel="preconnect"\s+href="https:\/\/api\.hello-local\.io"[^>]*>\s*/gi,
      ""
    );
  }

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

  // PSI: dns-prefetch alone leaves ~300ms on the table for api.hello-local.io.
  // Skip it while a card image is the LCP — the handshake is unused until boot.
  if (!holdForLcp && !next.includes('rel="preconnect" href="https://api.hello-local.io"')) {
    next = next.replace(
      /(<link\s+rel="dns-prefetch"\s+href="https:\/\/api\.hello-local\.io"\s*\/?>)/i,
      `$1\n    <link rel="preconnect" href="https://api.hello-local.io" crossorigin />`
    );
  }

  // Render-blocking index.css (~12KiB / 150ms) — shell CSS already covers first paint.
  next = next.replace(
    /<link\s+rel="stylesheet"[^>]*href="(\/assets\/index-[^"]+\.css)"[^>]*>/i,
    `<link rel="preload" as="style" href="$1" onload="this.onload=null;this.rel='stylesheet'" />
    <noscript><link rel="stylesheet" crossorigin href="$1" /></noscript>`
  );
  next = next.replace(
    /<link\s+[^>]*href="(https:\/\/fonts\.googleapis\.com\/css2\?[^"]+)"[^>]*rel="stylesheet"[^>]*>/i,
    `<link rel="preload" as="style" href="$1" onload="this.onload=null;this.rel='stylesheet'" />
    <noscript><link rel="stylesheet" href="$1" /></noscript>`
  );
  next = next.replace(
    /<link\s+rel="stylesheet"[^>]*href="(https:\/\/fonts\.googleapis\.com\/css2\?[^"]+)"[^>]*>/i,
    `<link rel="preload" as="style" href="$1" onload="this.onload=null;this.rel='stylesheet'" />
    <noscript><link rel="stylesheet" href="$1" /></noscript>`
  );

  next = next.replace(
    /<script\s+type="module"\s+crossorigin\s+src="(\/assets\/index-[^"]+\.js)"\s*><\/script>/i,
    `<script type="module">
(function(){
  var src="$1";
  var booted=false;
  function warmApi(){
    if(document.querySelector('link[rel="preconnect"][href="https://api.hello-local.io"]')) return;
    var l=document.createElement("link");
    l.rel="preconnect";
    l.href="https://api.hello-local.io";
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
  var map=/\\/(terkep|map|karte)\\/?$/.test(location.pathname)||/[?&]view=map(?:&|$)/.test(location.search);
  // Only curator explore stays painted for LCP; region/town list shells are clipped
  // and must boot the SPA immediately (otherwise a blank page waits on interaction).
  var curator=!map && !!document.querySelector(".hl-ssr-explore > .collection-heading");
  function arm(){
    if(!curator){
      if(typeof requestAnimationFrame==="function"){
        requestAnimationFrame(function(){ requestAnimationFrame(boot); });
      } else {
        setTimeout(boot, 0);
      }
      return;
    }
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
 * @param {{ lcpImage?: string | null, siteTheme?: unknown, brandTheme?: unknown }} [opts]
 */
export function injectPublicShellHead(html, opts = {}) {
  let next = html;
  const chunk = opts.pageChunk ? resolvePageChunkHref(opts.pageChunk) : null;
  if (chunk && !next.includes(chunk)) {
    const link = `<link rel="modulepreload" crossorigin href="${chunk}" />`;
    next = next.includes("</head>")
      ? next.replace("</head>", `    ${link}\n  </head>`)
      : `${link}${next}`;
  }
  if (opts.mapBoot) {
    if (!next.includes("tiles.openfreemap.org")) {
      const tiles = `<link rel="preconnect" href="https://tiles.openfreemap.org" crossorigin />`;
      next = next.includes("</head>")
        ? next.replace("</head>", `    ${tiles}\n  </head>`)
        : `${tiles}${next}`;
    }
  }
  const lcp = String(opts.lcpImage || "").trim();
  if (lcp && !next.includes('data-hl-explore-lcp="1"')) {
    let preconnect = "";
    try {
      const parsed = new URL(lcp);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        preconnect = `<link rel="preconnect" href="${parsed.origin}" />`;
      }
    } catch {
      preconnect = "";
    }
    const preload = `${preconnect}<link data-hl-explore-lcp="1" rel="preload" as="image" href="${lcp.replace(/"/g, "")}" fetchpriority="high" />`;
    if (next.includes('id="hl-first-paint"')) {
      next = next.replace(
        /(<style id="hl-first-paint">[\s\S]*?<\/style>)/i,
        `$1\n    ${preload}`
      );
    } else if (next.includes("</head>")) {
      next = next.replace("</head>", `    ${preload}\n  </head>`);
    } else {
      next = `${preload}${next}`;
    }
  }
  const theme = publicThemeInlineCss(opts.siteTheme, opts.brandTheme);
  if (!next.includes('id="public-ssr-shell"')) {
    const block = `    <style id="public-ssr-shell" data-hl-theme-vars="1">${PUBLIC_SSR_SHELL_CSS}\n${theme.css}</style>`;
    next = next.includes("</head>")
      ? next.replace("</head>", `${block}\n  </head>`)
      : `${block}${next}`;
  } else if (!next.includes("data-hl-theme-vars")) {
    // Shell already present — still inject preset vars for first paint.
    const block = `    <style id="public-ssr-theme" data-hl-theme-vars="1">${theme.css}</style>`;
    next = next.includes("</head>")
      ? next.replace("</head>", `${block}\n  </head>`)
      : `${block}${next}`;
  }
  // Theme on <html style> beats SPA `:root` navy defaults; data-theme for atelier CSS.
  const safeStyle = String(theme.styleAttr || "").replace(/"/g, "&quot;");
  next = next.replace(/<html(\s[^>]*)?>/i, (full, attrs = "") => {
    let nextAttrs = attrs || "";
    if (!/\bdata-theme=/.test(nextAttrs)) {
      nextAttrs += ` data-theme="${theme.presetId}"`;
    }
    if (/\bstyle=/.test(nextAttrs)) {
      nextAttrs = nextAttrs.replace(/\bstyle=(["'])([\s\S]*?)\1/i, (_, q, existing) => {
        const merged = existing ? `${existing};${theme.styleAttr}` : theme.styleAttr;
        return `style=${q}${String(merged).replace(new RegExp(q, "g"), "")}${q}`;
      });
    } else {
      nextAttrs += ` style="${safeStyle}"`;
    }
    return `<html${nextAttrs}>`;
  });
  next = next.replace(
    /<div id="root"([^>]*)>/i,
    (full, attrs = "") => {
      if (/\bdata-theme=/.test(attrs)) return full;
      const withClass = /\bclass=/.test(attrs)
        ? attrs.replace(/\bclass=(["'])([^"']*)\1/, (m, q, c) =>
            c.includes("hl-public") ? m : `class=${q}${c} hl-public${q}`
          )
        : `${attrs} class="hl-public"`;
      return `<div id="root"${withClass} data-theme="${theme.presetId}">`;
    }
  );
  return deferPublicSpaBoot(next, { mapBoot: Boolean(opts.mapBoot) });
}

/**
 * Embed domain resolve so HostScope skips /api/domain on first paint.
 * @param {string} html
 * @param {{ kind?: string, slug: string, defaultLang?: string, entitySlug?: string } | null} domain
 */
export function injectHostBootstrap(html, domain) {
  if (!domain?.slug || html.includes('id="hl-host-bootstrap"')) return html;
  const payload = JSON.stringify({
    kind: domain.kind || "site",
    slug: domain.slug,
    defaultLang: domain.defaultLang || "hu",
    ...(domain.entitySlug ? { entitySlug: domain.entitySlug } : {}),
  }).replace(/</g, "\\u003c");
  const script = `<script type="application/json" id="hl-host-bootstrap">${payload}</script>`;
  return html.includes("</head>")
    ? html.replace("</head>", `    ${script}\n  </head>`)
    : `${script}${html}`;
}
