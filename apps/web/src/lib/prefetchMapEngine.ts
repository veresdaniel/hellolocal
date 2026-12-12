/**
 * After first paint, warm the MapLibre chunk into the SW cache / HTTP cache.
 * Does not import MapComponent — that would parse ~300 KiB on the main thread.
 */
export function armMapEnginePrefetch(): void {
  if (typeof window === "undefined") return;
  if (import.meta.env.DEV) return;
  // Do not race the map route — that would download MapLibre twice on a cold PSI load.
  if (/\/(terkep|map|karte)\/?$/.test(window.location.pathname)) return;
  if (/(?:^|[?&])view=map(?:&|$)/.test(window.location.search)) return;
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (connection?.saveData) return;
  if (connection?.effectiveType === "slow-2g" || connection?.effectiveType === "2g") return;

  const run = () => {
    void fetch("/prefetch-assets.json", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const urls = Array.isArray(data?.map) ? data.map.filter(Boolean) : [];
        if (!urls.length) return;
        for (const href of urls) {
          if (document.querySelector(`link[rel="prefetch"][href="${href}"]`)) continue;
          const link = document.createElement("link");
          link.rel = "prefetch";
          link.as = "script";
          link.crossOrigin = "anonymous";
          link.href = href;
          document.head.appendChild(link);
        }
        navigator.serviceWorker?.controller?.postMessage({ type: "PRECACHE", urls });
      })
      .catch(() => undefined);
  };

  const idle = window.requestIdleCallback
    ? (cb: () => void) => window.requestIdleCallback(cb, { timeout: 4000 })
    : (cb: () => void) => window.setTimeout(cb, 2500);
  idle(run);
}
