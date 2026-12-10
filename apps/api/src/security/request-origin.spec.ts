import { isTrustedMutationOrigin } from "./request-origin";

describe("isTrustedMutationOrigin", () => {
  const allowed = new Set(["https://app.example.test"]);

  it("allows cookie-authenticated mutations only from an allowed origin", () => {
    expect(isTrustedMutationOrigin("POST", "https://app.example.test", true, allowed)).toBe(true);
    expect(isTrustedMutationOrigin("POST", undefined, true, allowed)).toBe(false);
    expect(isTrustedMutationOrigin("POST", "https://evil.example.test", true, allowed)).toBe(false);
  });

  it("rejects untrusted origins even when no cookie is present", () => {
    expect(isTrustedMutationOrigin("PATCH", "https://evil.example.test", false, allowed)).toBe(false);
  });

  it("allows non-cookie API mutations without Origin for non-browser clients", () => {
    expect(isTrustedMutationOrigin("POST", undefined, false, allowed)).toBe(true);
  });

  it("does not apply mutation-origin checks to safe methods", () => {
    expect(isTrustedMutationOrigin("GET", undefined, true, allowed)).toBe(true);
  });
});
