/**
 * Map a react-router error into what ErrorPage should show.
 * Never treat framework codes (e.g. Minified React error #310) as HTTP status.
 */

export type RouteErrorDisplay = {
  /** Real HTTP status when known; null for client/framework crashes. */
  statusCode: number | null;
  isBackendError: boolean;
  isClientError: boolean;
  rawMessage: string;
};

const REACT_OR_FRAMEWORK =
  /minified react error|react error\s*#|react\.dev\/errors|chunkloaderror|loading chunk/i;

/** Explicit HTTP phrasing only — never a bare 3-digit scrape. */
function httpStatusFromMessage(message: string): number | undefined {
  if (!message || REACT_OR_FRAMEWORK.test(message)) return undefined;
  const match = message.match(/(?:HTTP|status|failed[:\s]+)\s*([1-5]\d{2})\b/i);
  if (!match) return undefined;
  const code = Number.parseInt(match[1], 10);
  if (code >= 400 && code <= 599) return code;
  return undefined;
}

export function resolveRouteErrorDisplay(
  error: unknown,
  isRouteErrorResponse: (value: unknown) => value is { status: number; statusText: string; data?: unknown }
): RouteErrorDisplay {
  if (isRouteErrorResponse(error)) {
    let rawMessage = error.statusText || "";
    if (typeof error.data === "string") {
      rawMessage = error.data;
    } else if (error.data && typeof error.data === "object") {
      const data = error.data as { message?: string };
      rawMessage = data.message || error.statusText || "";
    }
    return {
      statusCode: error.status,
      isBackendError: true,
      isClientError: false,
      rawMessage,
    };
  }

  if (error instanceof Error) {
    const fromMessage = httpStatusFromMessage(error.message);
    if (fromMessage != null) {
      return {
        statusCode: fromMessage,
        isBackendError: false,
        isClientError: false,
        rawMessage: error.message,
      };
    }
    return {
      statusCode: null,
      isBackendError: false,
      isClientError: true,
      rawMessage: error.message,
    };
  }

  if (typeof error === "object" && error !== null) {
    const err = error as { status?: number; statusCode?: number; message?: string; error?: string };
    const code = err.status ?? err.statusCode;
    if (typeof code === "number" && code >= 400 && code <= 599) {
      return {
        statusCode: code,
        isBackendError: true,
        isClientError: false,
        rawMessage: err.message || err.error || "",
      };
    }
    return {
      statusCode: null,
      isBackendError: false,
      isClientError: true,
      rawMessage: err.message || err.error || "",
    };
  }

  return {
    statusCode: null,
    isBackendError: false,
    isClientError: true,
    rawMessage: "",
  };
}
