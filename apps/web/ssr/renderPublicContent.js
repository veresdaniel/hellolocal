/**
 * Crawlable HTML body fragments for high-value public routes (SSR inject into `#root`).
 * Complements social meta: bots/crawlers get readable content without waiting for the SPA.
 * Admin paths stay an empty shell with robots noindex via {@link applyAdminRobots}.
 */
import {
  applyHostScope,
  clip,
  escapeHtml,
  fetchPublicJson,
  parsePublicPath,
  plainText,
  refineCollectionRoute,
  resolveDomainHost,
} from "./socialMeta.js";

const CONTENT_KINDS = new Set(["site", "town", "place", "event", "sites", "collection"]);

const LABELS = {
  hu: {
    places: "Helyek",
    events: "Események",
    regions: "Régiók",
    home: "Kezdőlap",
    more: "Tovább",
    category: "Kategória",
    address: "Cím",
    when: "Időpont",
    atPlace: "Helyszín",
    town: "Település",
  },
  en: {
    places: "Places",
    events: "Events",
    regions: "Regions",
    home: "Home",
    more: "Read more",
    category: "Category",
    address: "Address",
    when: "When",
    atPlace: "Venue",
    town: "Town",
  },
  de: {
    places: "Orte",
    events: "Veranstaltungen",
    regions: "Regionen",
    home: "Startseite",
    more: "Weiter",
    category: "Kategorie",
    address: "Adresse",
    when: "Zeitpunkt",
    atPlace: "Ort",
    town: "Gemeinde",
  },
};

function labelsFor(lang) {
  return LABELS[lang] || LABELS.hu;
}

function asList(value) {
  if (Array.isArray(value)) return value;
  if (value && Array.isArray(value.items)) return value.items;
  if (value && Array.isArray(value.data)) return value.data;
  return [];
}

function paragraph(text, max = 600) {
  const clean = clip(text, max);
  return clean ? `<p>${escapeHtml(clean)}</p>` : "";
}

function linkItem(href, title, summary) {
  const name = escapeHtml(plainText(title) || href);
  const desc = clip(summary, 180);
  return `<li><a href="${escapeHtml(href)}"><strong>${name}</strong></a>${
    desc ? ` — ${escapeHtml(desc)}` : ""
  }</li>`;
}

function siteBase(lang, siteKey) {
  return siteKey ? `/${lang}/${siteKey}` : `/${lang}`;
}

function placeHref(lang, siteKey, slug, townSlug) {
  const place = encodeURIComponent(slug);
  const town = townSlug ? `${encodeURIComponent(townSlug)}/` : "";
  return `${siteBase(lang, siteKey)}/${town}${place}`;
}

function eventHref(lang, siteKey, slug) {
  return `${siteBase(lang, siteKey)}/event/${encodeURIComponent(slug)}`;
}

function collectionItemHref(lang, item) {
  if (!item?.contentSlug) return "";
  if (item.kind === "event") return eventHref(lang, item.siteSlug, item.contentSlug);
  return placeHref(lang, item.siteSlug, item.contentSlug, item.townSlug);
}

const COLLECTION_SEARCH = {
  hu: "Keresés címre vagy leírásra",
  en: "Search by title or description",
  de: "Nach Titel oder Beschreibung suchen",
};

function formatWhen(start, end, lang) {
  if (!start) return "";
  try {
    const startDate = new Date(start);
    if (Number.isNaN(startDate.getTime())) return plainText(start);
    const locale = lang === "de" ? "de-DE" : lang === "en" ? "en-GB" : "hu-HU";
    const startText = startDate.toLocaleString(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    });
    if (!end) return startText;
    const endDate = new Date(end);
    if (Number.isNaN(endDate.getTime())) return startText;
    return `${startText} – ${endDate.toLocaleString(locale, {
      dateStyle: "medium",
      timeStyle: "short",
    })}`;
  } catch {
    return plainText(start);
  }
}

export async function loadPlatform(apiUrl, lang, siteKey, forward = null) {
  const key = encodeURIComponent(siteKey);
  let data = await fetchPublicJson(
    `${apiUrl}/api/public/${lang}/${key}/platform`,
    1200,
    forward
  );
  if (!data?.site && lang !== "hu") {
    data = await fetchPublicJson(
      `${apiUrl}/api/public/hu/${key}/platform`,
      1200,
      forward
    );
  }
  return data;
}

async function loadEntity(apiUrl, lang, siteKey, kind, slug, forward = null) {
  const collection = kind === "place" ? "places" : "events";
  const sitePart = encodeURIComponent(siteKey || "default");
  let data = await fetchPublicJson(
    `${apiUrl}/api/public/${lang}/${sitePart}/${collection}/${encodeURIComponent(slug)}`,
    1200,
    forward
  );
  if (!data && lang !== "hu") {
    data = await fetchPublicJson(
      `${apiUrl}/api/public/hu/${sitePart}/${collection}/${encodeURIComponent(slug)}`,
      1200,
      forward
    );
  }
  return data;
}

function renderSitesBody(lang, sites, labels) {
  const items = asList(sites)
    .slice(0, 40)
    .map((site) => {
      const slug = site.slug || site.siteKey;
      if (!slug || !site.name) return "";
      return linkItem(
        `/${lang}/${encodeURIComponent(slug)}`,
        site.name,
        site.shortDescription || site.seoDescription || site.description
      );
    })
    .filter(Boolean)
    .join("");
  return `
    <main>
      <h1>${escapeHtml(labels.regions)}</h1>
      <p>${escapeHtml(lang === "hu" ? "Fedezd fel a régiókat" : lang === "de" ? "Regionen entdecken" : "Discover the regions")}</p>
      ${items ? `<nav aria-label="${escapeHtml(labels.regions)}"><ul>${items}</ul></nav>` : ""}
    </main>`;
}

function categoryKey(name) {
  return String(name || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");
}

function foldTopic(raw) {
  return String(raw || "")
    .trim()
    .toLocaleLowerCase("hu-HU")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Drop curator chips that match the open town+category filter (or same path). */
function filterExploreCollections(collections, opts = {}) {
  const town = String(opts.townSlug || "").trim().toLowerCase();
  const townName = foldTopic(opts.townName || "");
  const categories = (opts.categoryKeys || []).map(categoryKey).filter(Boolean);
  const currentPath =
    String(opts.currentPath || "")
      .split("?")[0]
      .replace(/\/+$/, "") || "/";
  const lang = opts.lang || "hu";
  return (collections || []).filter((item) => {
    const href = `/${lang}/${item.slug}`.replace(/\/+$/, "") || "/";
    if (href === currentPath) return false;
    if (!town || !categories.length) return true;
    const text = foldTopic(`${item.slug || ""} ${item.title || ""}`);
    const townHit =
      (item.townSlugs || []).some((slug) => String(slug).toLowerCase() === town) ||
      text.includes(foldTopic(town)) ||
      (townName && (text.includes(townName) || text.includes(`${townName}en`)));
    if (!townHit) return true;
    const categoryHit = categories.some((key) => {
      const spaced = foldTopic(key.replace(/-/g, " "));
      return (
        (item.categoryKeys || []).some((itemKey) => categoryKey(itemKey) === key) ||
        text.includes(spaced) ||
        text.includes(foldTopic(key))
      );
    });
    return !categoryHit;
  });
}

/** Sentence-case slug/all-lowercase labels (`templomok` → `Templomok`). */
function formatPublicHeading(raw) {
  const text = String(raw || "")
    .trim()
    .replace(/\s+/g, " ");
  if (!text) return "";
  const chars = Array.from(text);
  const first = chars[0];
  const rest = chars.slice(1).join("");
  const upperFirst = first.toLocaleUpperCase("hu-HU");
  const lower = text.toLocaleLowerCase("hu-HU");
  if (text === lower) return upperFirst + rest.toLocaleLowerCase("hu-HU");
  if (first !== upperFirst) return upperFirst + rest;
  return text;
}

/** Discover heading — keep in sync with `public.explore.siteTitle` / PlacesListView. */
function discoverTitle(lang, siteName) {
  const name = formatPublicHeading(plainText(siteName) || "");
  if (!name) return lang === "de" ? "Entdecken" : lang === "en" ? "Explore" : "Felfedezés";
  if (lang === "en") return `Explore ${name}`;
  if (lang === "de") return `${name} entdecken`;
  return formatPublicHeading(`${name} felfedezése`);
}

function listLead(lang, name) {
  const label = plainText(name) || "";
  if (!label) return "";
  if (lang === "en") return `Sights and events in ${label}, in one list, with a map.`;
  if (lang === "de") return `Sehenswürdigkeiten und Veranstaltungen in ${label}, an einem Ort, mit Karte.`;
  return `${label} látnivalói és programjai egy helyen: helyek, események és térkép.`;
}

/**
 * Mobile LCP candidate: same-origin 480 WebP, or a Cloudinary transform
 * around 480px. A full upload JPEG on Slow 4G is what drops the lab score.
 */
function lcpDeliveryUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  if (/\/marketing\/map-szeged(?:-\d+)?\.(webp|jpg|jpeg|png)$/i.test(raw)) {
    return "/marketing/map-szeged-480.webp";
  }
  if (
    /res\.cloudinary\.com/i.test(raw) &&
    /\/upload\//.test(raw) &&
    !/\/upload\/(?:[^/]+,)*f_auto/.test(raw)
  ) {
    return raw.replace(/\/upload\//, "/upload/f_auto,q_auto,w_480,c_limit/");
  }
  return raw;
}

/** Map spotlight card is 340px wide — same transform as MapComponent.sheetPhoto. */
function mapSheetDeliveryUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  if (/res\.cloudinary\.com/i.test(raw) && /\/upload\//.test(raw)) {
    if (/w_\d+/.test(raw)) return raw.replace(/w_\d+/, "w_360");
    if (/\/upload\/(?:[^/]+,)*f_auto/.test(raw)) {
      return raw.replace(/\/upload\//, "/upload/w_360,");
    }
    return raw.replace(/\/upload\//, "/upload/w_360,f_auto,q_auto/");
  }
  return raw;
}

function mapSheetLcpHtml(image) {
  const src = escapeHtml(mapSheetDeliveryUrl(image));
  if (!src) return "";
  return `<div id="hl-lcp"><style>#hl-lcp{position:fixed;z-index:8;top:76px;right:16px;left:auto;width:min(340px,calc(100% - 32px));pointer-events:none}#hl-lcp .hl-lcp-sheet{display:flex;flex-direction:column;overflow:hidden;border-radius:18px;background:#fffdf9;box-shadow:0 18px 40px rgba(27,23,48,.22)}#hl-lcp img{display:block;width:100%;height:148px;object-fit:cover}#hl-lcp .hl-lcp-copy{height:56px}@media(max-width:767px){#hl-lcp{top:auto;left:12px;right:12px;bottom:calc(128px + env(safe-area-inset-bottom));width:auto}#hl-lcp .hl-lcp-sheet{flex-direction:row;align-items:flex-start;gap:10px;padding:12px}#hl-lcp img{width:72px;height:72px;border-radius:12px;flex:none}#hl-lcp .hl-lcp-copy{flex:1;height:72px;border-radius:8px;background:rgba(27,23,48,.06)}}</style><div class="hl-lcp-sheet"><img alt="" width="340" height="148" fetchpriority="high" decoding="async" src="${src}" /><div class="hl-lcp-copy" aria-hidden="true"></div></div></div>`;
}

/** Prefer card → hero → platform placeholder → local marketing 480 (mobile LCP). */
function firstCardImage(places, platform) {
  const first = asList(places).find((p) => p && (p.cardImage || p.heroImage || p.name));
  const raw =
    (first && (first.cardImage || first.heroImage)) ||
    platform?.placeholders?.placeCard ||
    platform?.defaultPlaceholderCardImage ||
    "";
  const url = lcpDeliveryUrl(raw);
  return url || "/marketing/map-szeged-480.webp";
}

function renderFirstListCard(lang, siteKey, places, platform) {
  const first = asList(places).find((p) => p?.slug && p?.name);
  if (!first) return { html: "", lcpImage: null };
  const href = placeHref(lang, siteKey, first.slug, first.townSlug);
  const name = escapeHtml(plainText(first.name));
  const img = firstCardImage(places, platform);
  const imgEsc = escapeHtml(img);
  const srcset = img.includes("map-szeged")
    ? ` srcset="/marketing/map-szeged-480.webp 480w, /marketing/map-szeged-720.webp 720w" sizes="(max-width: 680px) 92vw, (max-width: 1040px) 45vw, 30vw"`
    : "";
  const html = `
      <section class="hl-ssr-discover" aria-label="${escapeHtml(labelsFor(lang).places)}">
        <a class="list-card list-card--ssr" href="${escapeHtml(href)}">
          <div class="list-card__media">
            <div class="list-card__media-fill">
              <img alt="${name}" width="500" height="320"${srcset}
                loading="eager" decoding="sync" fetchpriority="high"
                src="${imgEsc}"
                style="width:100%;height:100%;object-fit:cover;object-position:center top;display:block" />
            </div>
          </div>
          <div class="list-card__body"><strong>${name}</strong></div>
        </a>
      </section>`;
  return { html, lcpImage: img };
}

/**
 * Curator page first paint: title, search, description, and cards.
 * The first image is the lab LCP, so it must be in the document — waiting
 * for the SPA bundle is what lands mobile around 85.
 */
function renderCollectionExplore(lang, data) {
  const title = escapeHtml(formatPublicHeading(plainText(data.title || data.slug)));
  const lead = clip(data.description, 700);
  const search = escapeHtml(COLLECTION_SEARCH[lang] || COLLECTION_SEARCH.hu);
  const items = asList(data.items).filter((item) => item?.title);
  let lcpImage = lcpDeliveryUrl(data.heroImage || "");
  const cards = items
    .map((item, index) => {
      const href = collectionItemHref(lang, item);
      if (!href) return "";
      const name = escapeHtml(plainText(item.title));
      const img = lcpDeliveryUrl(item.image || "");
      if (index === 0 && img) lcpImage = img;
      const media = img
        ? `<div class="list-card__media"><div class="list-card__media-fill"><img alt="${name}" width="500" height="320" ${
            index === 0
              ? 'loading="eager" decoding="sync" fetchpriority="high"'
              : 'loading="lazy" decoding="async" fetchpriority="low"'
          } src="${escapeHtml(img)}" style="width:100%;height:100%;object-fit:cover;display:block" /></div></div>`
        : "";
      const cardClass = index === 0 ? "list-card list-card--ssr" : "list-card";
      return `<a class="${cardClass}" href="${escapeHtml(href)}">${media}<div class="list-card__body"><strong>${name}</strong></div></a>`;
    })
    .filter(Boolean)
    .join("");
  const html = `
    <main class="hl-ssr hl-ssr-explore">
      <div class="collection-heading">
        <h1 class="places-discover__title collection-heading__title">${title}</h1>
        ${
          cards
            ? `<form class="collection-heading__search" role="search" onsubmit="return false"><input type="search" placeholder="${search}" aria-label="${search}" /></form>`
            : ""
        }
      </div>
      ${
        lead
          ? `<div class="hl-content-card" style="background:var(--hl-card,#fffdf9);color:var(--hl-ink,#1b1730);border-radius:var(--hl-radius-card,16px);padding:var(--hl-card-pad,20px);margin:0 0 28px;line-height:1.6;font-size:1.05rem">${escapeHtml(lead)}</div>`
          : ""
      }
      ${cards ? `<div class="places-grid">${cards}</div>` : ""}
    </main>`;
  return { html, lcpImage: lcpImage || null };
}

function renderRegionBody(lang, siteKey, platform, places, events, labels, townSlug, opts = {}) {
  const site = platform?.site || {};
  const title = plainText(site.name) || siteKey;
  const lead =
    platform?.seo?.defaultDescription ||
    site.shortDescription ||
    site.description ||
    "";
  const placeItems = asList(places)
    .slice(0, 40)
    .map((place) => {
      if (!place?.slug || !place?.name) return "";
      return linkItem(
        placeHref(lang, siteKey, place.slug, place.townSlug),
        place.name,
        place.shortDescription || place.description
      );
    })
    .filter(Boolean)
    .join("");
  const eventItems = asList(events)
    .slice(0, 20)
    .map((event) => {
      if (!event?.slug || !event?.name) return "";
      return linkItem(
        eventHref(lang, siteKey, event.slug),
        event.name,
        event.shortDescription || event.description
      );
    })
    .filter(Boolean)
    .join("");
  const heading = townSlug ? `${plainText(townSlug)} · ${title}` : title;
  // Custom-host explore: match SPA discover title + first list-card so LCP img
  // is in the initial document (PSI: not found in document → wait for SPA).
  if (opts.exploreShell) {
    const card = renderFirstListCard(lang, siteKey, places, platform);
    return {
      html: `
    <main class="hl-ssr hl-ssr-explore">
      <h1 class="places-discover__title">${escapeHtml(discoverTitle(lang, opts.leadName || title))}</h1>
      <p class="places-discover__intro-copy">${escapeHtml(listLead(lang, opts.leadName || title))}</p>
      ${
        Array.isArray(opts.collections) && opts.collections.length
          ? `<nav class="places-discover__collections" aria-label="${escapeHtml(lang === "de" ? "Kuratierte Listen" : lang === "en" ? "Curated lists" : "Válogatott listák")}"><ul>${filterExploreCollections(
              opts.collections,
              {
                lang,
                currentPath: opts.currentPath,
                townSlug: opts.townSlug || townSlug,
                townName: opts.townName || opts.leadName,
                categoryKeys: opts.categoryKeys || [],
              }
            )
              .map(
                (item) =>
                  `<li><a href="${escapeHtml(`/${lang}/${item.slug}`)}">${escapeHtml(formatPublicHeading(item.title))}</a></li>`
              )
              .join("")}</ul></nav>`
          : ""
      }
      ${card.html}
      ${
        placeItems
          ? `<section class="hl-ssr-links"><h2>${escapeHtml(labels.places)}</h2><ul>${placeItems}</ul></section>`
          : ""
      }
      ${
        eventItems
          ? `<section class="hl-ssr-links"><h2>${escapeHtml(labels.events)}</h2><ul>${eventItems}</ul></section>`
          : ""
      }
    </main>`,
      lcpImage: card.lcpImage,
    };
  }
  // No "Régiók → /:lang" crumb: on custom domains /:lang is this home; on the
  // platform host that path is the marketing overview, not the region list.
  return {
    html: `
    <main>
      <h1>${escapeHtml(discoverTitle(lang, opts.leadName || heading))}</h1>
      ${paragraph(listLead(lang, opts.leadName || heading) || lead, 500)}
      ${
        placeItems
          ? `<section><h2>${escapeHtml(labels.places)}</h2><ul>${placeItems}</ul></section>`
          : ""
      }
      ${
        eventItems
          ? `<section><h2>${escapeHtml(labels.events)}</h2><ul>${eventItems}</ul></section>`
          : ""
      }
    </main>`,
    lcpImage: null,
  };
}

/**
 * Visible first paint, outside #root, so the SPA hide cannot delay LCP.
 * Place/event: hero + fixed nav chrome (matches FloatingHeader) so the menu
 * does not pop in and shift the hero when the SPA reveals.
 */
function visibleLcpHtml(title, lead, hero, opts = {}) {
  const safeTitle = escapeHtml(plainText(title));
  const safeLead = escapeHtml(clip(plainText(lead), 700));
  // Match PlaceDetailPage hero: 16/9, max 640 — not 52vh (that caused CLS on reveal).
  const img = hero
    ? `<div style="box-sizing:border-box;width:100%;max-width:1920px;margin:0 auto;aspect-ratio:16/9;max-height:640px;overflow:hidden;position:relative;background:#e7e4dc"><img alt="${safeTitle}" width="960" height="540" loading="eager" decoding="sync" fetchpriority="high" src="${escapeHtml(hero)}" style="width:100%;height:100%;object-fit:cover;display:block" /></div>`
    : "";
  if (opts.heroOnly) {
    if (!img) return "";
    // FloatingHeader owns the nav slot in the SPA. Do not stack a second fixed
    // bar in LCP HTML — that caused a double-height jump on reveal.
    return `<div id="hl-lcp" style="box-sizing:border-box;width:100%;margin:0;padding:0">${img}</div>`;
  }
  return `<div id="hl-lcp" style="box-sizing:border-box;min-height:100vh;background:#f6f4ef;color:#1b1730;font-family:'Source Sans 3',system-ui,sans-serif">
    ${img}
    <div style="box-sizing:border-box;max-width:1120px;margin:0 auto;padding:88px 20px 28px">
      <h1 style="margin:0 0 16px;font-size:clamp(32px,6vw,48px);line-height:1.05;letter-spacing:-0.03em">${safeTitle}</h1>
      ${safeLead ? `<p style="margin:0;background:#fff;border-radius:16px;padding:20px;font-size:18px;line-height:1.6">${safeLead}</p>` : ""}
    </div>
  </div>`;
}

function placeLeadText(place) {
  const name = plainText(place.name);
  const town = plainText(place.townName);
  const category = plainText(place.category);
  let text = plainText(place.shortDescription || place.seo?.description || name);
  const has = (value) => value && text.toLowerCase().includes(value.toLowerCase());
  if (town && !has(town)) text = `${text} ${town}.`;
  if (category && !has(category)) text = `${text} ${category}.`;
  return text;
}

function renderPlaceBody(lang, siteKey, place, labels) {
  const name = plainText(place.name) || place.slug;
  const site = siteKey || place.siteKey || "";
  const category = plainText(place.category);
  const address = plainText(place.contact?.address || place.address);
  const body = place.description || place.shortDescription || place.seo?.description || "";
  return `
    <main>
      <p><a href="${escapeHtml(siteBase(lang, site))}">${escapeHtml(labels.home)}</a></p>
      <h1>${escapeHtml(name)}</h1>
      ${category ? `<p>${escapeHtml(labels.category)}: ${escapeHtml(category)}</p>` : ""}
      ${address ? `<p>${escapeHtml(labels.address)}: ${escapeHtml(address)}</p>` : ""}
      ${paragraph(placeLeadText(place), 400)}
      ${paragraph(body, 900)}
      <p><a href="${escapeHtml(siteBase(lang, site))}">${escapeHtml(labels.more)}</a></p>
    </main>`;
}

function renderEventBody(lang, siteKey, event, labels) {
  const name = plainText(event.name) || event.slug;
  const site = siteKey || event.siteKey || "";
  const when = formatWhen(event.startDate, event.endDate, lang);
  const venueName = plainText(event.placeName);
  const venueSlug = event.placeSlug;
  const venueTownSlug = event.placeTownSlug || event.townSlug || null;
  const venueLink =
    venueName && venueSlug
      ? `<p>${escapeHtml(labels.atPlace)}: <a href="${escapeHtml(
          placeHref(lang, site, venueSlug, venueTownSlug)
        )}">${escapeHtml(venueName)}</a></p>`
      : venueName
        ? `<p>${escapeHtml(labels.atPlace)}: ${escapeHtml(venueName)}</p>`
        : "";
  const body = event.description || event.shortDescription || event.seo?.description || "";
  return `
    <main>
      <p><a href="${escapeHtml(siteBase(lang, site))}">${escapeHtml(labels.home)}</a></p>
      <h1>${escapeHtml(name)}</h1>
      ${when ? `<p>${escapeHtml(labels.when)}: ${escapeHtml(when)}</p>` : ""}
      ${venueLink}
      ${paragraph(event.shortDescription || event.seo?.description, 300)}
      ${paragraph(body, 900)}
      <p><a href="${escapeHtml(siteBase(lang, site))}">${escapeHtml(labels.more)}</a></p>
    </main>`;
}

/** True when the public path is an admin console route (`/:lang/.../admin` or `/admin`). */
export function isAdminPath(pathname) {
  return parsePublicPath(pathname).kind === "admin";
}

/** Force `noindex, nofollow` on the SPA shell for admin HTML responses. */
export function applyAdminRobots(html) {
  const tag = '<meta name="robots" content="noindex, nofollow" />';
  if (/<meta\s+name\s*=\s*"robots"/i.test(html)) {
    return html.replace(
      /<meta\s+name\s*=\s*"robots"\s+content\s*=\s*"[^"]*"\s*\/?>/i,
      tag
    );
  }
  return html.replace("</head>", `    ${tag}\n  </head>`);
}

/**
 * Inject a pre-rendered body into `#root` (empty shell stays untouched when `body` is falsy).
 * @param {string} html SPA index.html shell
 * @param {string | null | undefined} body Inner HTML for `#root`
 */
export function injectRootContent(html, body) {
  if (!body) return html;
  // `hl-ssr-explore` contains the substring `hl-ssr` but is not the shell class.
  // Skipping the wrapper left the list card unstyled, so the map placeholder
  // painted full-bleed until the SPA replaced it.
  const hasShellClass = /(?:^|[\s"'])hl-ssr(?:[\s"']|$)/.test(body);
  const wrapped = hasShellClass
    ? body
    : `<article class="hl-ssr hl-public">${body}</article>`;
  if (html.includes('<div id="root"></div>')) {
    return html.replace(
      '<div id="root"></div>',
      `<div id="root" class="hl-public">${wrapped}</div>`
    );
  }
  return html.replace(
    /<div id="root"[^>]*>[\s\S]*?<\/div>/i,
    `<div id="root" class="hl-public">${wrapped}</div>`
  );
}

/**
 * Build crawlable HTML for high-value public routes (region, town, place, event, region list).
 * Returns `{ html, lcpImage }` or null when the path should stay an empty SPA shell.
 * Pass `requestHost` / `requestProto` on custom domains so `/hu` is the tenant home
 * (not the platform region list) — same host-scope as resolvePublicShare.
 * @param {{ resolvedHost?: object | null }} [opts] Skip duplicate /api/domain when already resolved.
 */
export async function buildPublicContentHtml({
  pathname,
  apiUrl,
  requestHost = null,
  requestProto = "https",
  resolvedHost = null,
  mapView = false,
  search = "",
}) {
  let route = parsePublicPath(pathname);
  const base = String(apiUrl || "").replace(/\/$/, "");
  if (!base) return null;

  const host = String(requestHost || "")
    .toLowerCase()
    .split(":")[0]
    .replace(/\.$/, "");
  const forward =
    host && host !== "localhost" && host !== "127.0.0.1"
      ? { host, proto: requestProto || "https" }
      : null;
  if (forward?.host) {
    const resolved =
      resolvedHost || (await resolveDomainHost(base, forward.host, forward));
    if (resolved) route = applyHostScope(route, resolved);
  }

  // Short place URLs look like town paths — resolve slug entity type.
  if (route.kind === "town" && route.slug && route.siteKey) {
    const parts = String(pathname || "/")
      .split("?")[0]
      .split("/")
      .filter(Boolean);
    const viewSeg = parts[3];
    const isTownView =
      viewSeg === "lista" ||
      viewSeg === "list" ||
      viewSeg === "liste" ||
      viewSeg === "terkep" ||
      viewSeg === "map" ||
      viewSeg === "karte";
    if (!isTownView) {
      const key = encodeURIComponent(route.siteKey);
      const resolved = await fetchPublicJson(
        `${base}/api/public/${route.lang}/${key}/resolve/${encodeURIComponent(route.slug)}`,
        1000,
        forward
      );
      if (resolved?.entityType === "place") {
        route = {
          kind: "place",
          lang: route.lang,
          siteKey: route.siteKey,
          slug: resolved.canonical?.slug || route.slug,
        };
      }
    }
  }

  route = await refineCollectionRoute(route, pathname, base, forward);
  if (!CONTENT_KINDS.has(route.kind)) return null;
  const labels = labelsFor(route.lang);

  const wrap = (html, lcpImage = null, theme = null, lcpHtml = null) =>
    html
      ? {
          html,
          lcpImage,
          lcpHtml,
          kind: route.kind,
          siteTheme: theme?.siteTheme ?? null,
          brandTheme: theme?.brandTheme ?? null,
        }
      : null;

  try {
    if (route.kind === "sites") {
      const sites =
        (await fetchPublicJson(
          `${base}/api/public/${route.lang}/default/sites?limit=40`,
          1200,
          forward
        )) ||
        (route.lang !== "hu"
          ? await fetchPublicJson(
              `${base}/api/public/hu/default/sites?limit=40`,
              1200,
              forward
            )
          : null);
      if (!asList(sites).length) return null;
      return wrap(renderSitesBody(route.lang, sites, labels));
    }

    if (route.kind === "site" || route.kind === "town") {
      if (!route.siteKey) return null;
      const key = encodeURIComponent(route.siteKey);
      const townQuery =
        route.kind === "town" && route.slug
          ? `&town=${encodeURIComponent(route.slug)}`
          : "";
      const [platform, places, events, townsPayload, collections] = await Promise.all([
        loadPlatform(base, route.lang, route.siteKey, forward),
        fetchPublicJson(
          `${base}/api/public/${route.lang}/${key}/places?limit=40${townQuery}`,
          1200,
          forward
        ),
        fetchPublicJson(
          `${base}/api/public/${route.lang}/${key}/events?limit=20`,
          1200,
          forward
        ),
        route.kind === "town"
          ? fetchPublicJson(`${base}/api/public/${route.lang}/${key}/towns`, 1200, forward)
          : null,
        fetchPublicJson(
          (() => {
            const params = new URLSearchParams({
              lang: route.lang,
              site: route.siteKey,
            });
            if (route.kind === "town" && route.slug) params.set("town", route.slug);
            const qs = String(search || "").replace(/^\?/, "");
            const categoryKeys = new URLSearchParams(qs)
              .getAll("category")
              .flatMap((value) => String(value).split(","))
              .map((value) => categoryKey(value))
              .filter(Boolean);
            if (route.kind === "town" && route.slug && categoryKeys.length) {
              params.set("excludeTown", route.slug);
              params.set("excludeCategory", categoryKeys.join(","));
            }
            return `${base}/api/public/collections/for-list?${params.toString()}`;
          })(),
          1200,
          forward
        ),
      ]);
      if (!platform?.site && !asList(places).length && !asList(events).length) return null;
      // Explore shell only on custom-host home (list), not map path segments.
      const pathTail = String(pathname || "")
        .split("/")
        .filter(Boolean)
        .slice(1);
      const isMap =
        pathTail.includes("map") || pathTail.includes("terkep") || pathTail.includes("karte");
      const exploreShell = Boolean(forward?.host) && !isMap;
      const townRows = Array.isArray(townsPayload?.towns) ? townsPayload.towns : [];
      const townName =
        route.kind === "town"
          ? townRows.find((town) => town?.slug === route.slug)?.name || route.slug
          : platform?.site?.name;
      const pageCategoryKeys = new URLSearchParams(String(search || "").replace(/^\?/, ""))
        .getAll("category")
        .flatMap((value) => String(value).split(","))
        .map((value) => categoryKey(value))
        .filter(Boolean);
      const region = renderRegionBody(
        route.lang,
        route.siteKey,
        platform,
        places,
        route.kind === "town" ? [] : events,
        labels,
        route.kind === "town" ? route.slug : "",
        {
          exploreShell,
          leadName: formatPublicHeading(townName || ""),
          collections: asList(collections),
          currentPath: pathname,
          townSlug: route.kind === "town" ? route.slug : "",
          townName,
          categoryKeys: pageCategoryKeys,
        }
      );
      if (isMap || mapView) {
        const townHero =
          route.kind === "town"
            ? townRows.find((town) => town?.slug === route.slug)?.heroImage
            : "";
        const sheet = mapSheetDeliveryUrl(
          townHero || platform?.site?.heroImage || region.lcpImage || ""
        );
        return wrap(region.html, sheet || null, {
          siteTheme: platform?.siteTheme ?? null,
          brandTheme: platform?.brand?.theme ?? null,
        }, sheet ? mapSheetLcpHtml(sheet) : null);
      }
      return wrap(region.html, region.lcpImage, {
        siteTheme: platform?.siteTheme ?? null,
        brandTheme: platform?.brand?.theme ?? null,
      });
    }

    if (route.kind === "place" || route.kind === "event") {
      if (!route.slug) return null;
      const siteKeyHint = route.siteKey || "default";
      const [entity, platform] = await Promise.all([
        loadEntity(base, route.lang, route.siteKey, route.kind, route.slug, forward),
        loadPlatform(base, route.lang, siteKeyHint, forward),
      ]);
      if (!entity?.name && !entity?.slug) return null;
      const siteKey = route.siteKey || entity.siteKey || "";
      const html =
        route.kind === "place"
          ? renderPlaceBody(route.lang, siteKey, entity, labels)
          : renderEventBody(route.lang, siteKey, entity, labels);
      const hero =
        route.kind === "place"
          ? String(
              entity.heroImage ||
                platform?.defaultPlaceholderDetailHeroImage ||
                ""
            ).trim()
          : String(entity.heroImage || "").trim();
      return wrap(
        html,
        hero || null,
        {
          siteTheme: platform?.siteTheme ?? null,
          brandTheme: platform?.brand?.theme ?? null,
        },
        visibleLcpHtml(
          entity.name || entity.slug,
          entity.shortDescription || entity.seo?.description || "",
          hero,
          { heroOnly: true }
        )
      );
    }

    if (route.kind === "collection" && route.slug) {
      const data = await fetchPublicJson(
        `${base}/api/public/collections/by-slug/${encodeURIComponent(route.slug)}?lang=${route.lang}`,
        1200,
        forward
      );
      if (!data?.title && !data?.slug) return null;
      const shell = renderCollectionExplore(route.lang, data);
      if (mapView) {
        const sheet = mapSheetDeliveryUrl(
          data.heroImage || shell.lcpImage || ""
        );
        const crawl = String(shell.html || "").replace("hl-ssr-explore", "hl-ssr");
        return wrap(crawl, sheet || null, null, sheet ? mapSheetLcpHtml(sheet) : null);
      }
      return wrap(shell.html, shell.lcpImage, null, null);
    }
  } catch (error) {
    console.error(`[SSR] Public content failed for ${pathname}: ${error.message}`);
  }
  return null;
}
