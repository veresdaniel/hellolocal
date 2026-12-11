import { describe, expect, it } from "vitest";
import {
  parseStoredVersion,
  resolveVersionUpdateMode,
  versionFingerprint,
} from "../../apps/web/src/services/version.service";

describe("version update mode", () => {
  it("parses legacy and fingerprint storage", () => {
    expect(parseStoredVersion("1.0.186-beta")).toEqual({ version: "1.0.186-beta" });
    expect(parseStoredVersion("1.0.186-beta|abc123")).toEqual({
      version: "1.0.186-beta",
      buildHash: "abc123",
    });
    expect(versionFingerprint({ version: "1.0.1", buildHash: "deadbeef" })).toBe(
      "1.0.1|deadbeef"
    );
  });

  it("defaults to soft reload that keeps the session", () => {
    expect(
      resolveVersionUpdateMode("1.0.185-beta|old", {
        version: "1.0.186-beta",
        buildHash: "new",
        timestamp: 1,
      })
    ).toBe("soft");
  });

  it("uses hard mode on major bump or forceSessionReset", () => {
    expect(
      resolveVersionUpdateMode("1.0.185-beta|old", {
        version: "2.0.0-beta",
        buildHash: "new",
        timestamp: 1,
      })
    ).toBe("hard");
    expect(
      resolveVersionUpdateMode("1.0.185-beta|old", {
        version: "1.0.186-beta",
        buildHash: "new",
        timestamp: 1,
        forceSessionReset: true,
      })
    ).toBe("hard");
  });
});
