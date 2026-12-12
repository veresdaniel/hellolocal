import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Mount children only after the placeholder scrolls near the viewport.
 * Keeps heavy chunks (gallery, embedded map) off the first main-thread window.
 */
export function WhenNear({
  children,
  minHeight = 0,
}: {
  children: ReactNode;
  minHeight?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setShow(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setShow(true);
      },
      { rootMargin: "280px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  if (show) return <>{children}</>;
  // Zero-size sentinel only — never reserve a blank navy strip with minHeight.
  return (
    <div
      ref={ref}
      aria-hidden
      style={{ height: 0, width: "100%", overflow: "hidden", margin: 0, padding: 0 }}
      data-min-height={minHeight || undefined}
    />
  );
}
