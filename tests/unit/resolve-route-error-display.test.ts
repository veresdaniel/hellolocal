import { describe, expect, it } from "vitest";
import { resolveRouteErrorDisplay } from "../../apps/web/src/pages/resolveRouteErrorDisplay";

function isRouteErrorResponse(value: unknown): value is {
  status: number;
  statusText: string;
  data?: unknown;
} {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    typeof (value as { status: unknown }).status === "number" &&
    "statusText" in value
  );
}

describe("resolveRouteErrorDisplay", () => {
  it("does not treat Minified React error #310 as an HTTP status", () => {
    const display = resolveRouteErrorDisplay(
      new Error(
        "Minified React error #310; visit https://react.dev/errors/310 for the full message"
      ),
      isRouteErrorResponse
    );
    expect(display.statusCode).toBeNull();
    expect(display.isClientError).toBe(true);
    expect(display.isBackendError).toBe(false);
  });

  it("keeps real route HTTP statuses", () => {
    const display = resolveRouteErrorDisplay(
      { status: 503, statusText: "Service Unavailable", data: { message: "down" } },
      isRouteErrorResponse
    );
    expect(display.statusCode).toBe(503);
    expect(display.isBackendError).toBe(true);
    expect(display.rawMessage).toBe("down");
  });

  it("reads HTTP status only from explicit request phrasing", () => {
    const display = resolveRouteErrorDisplay(
      new Error("Request failed: 404"),
      isRouteErrorResponse
    );
    expect(display.statusCode).toBe(404);
    expect(display.isClientError).toBe(false);
  });

  it("ignores unrelated three-digit numbers in messages", () => {
    const display = resolveRouteErrorDisplay(
      new Error("Room 310 is unavailable"),
      isRouteErrorResponse
    );
    expect(display.statusCode).toBeNull();
    expect(display.isClientError).toBe(true);
  });
});
