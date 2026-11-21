import { describe, expect, it } from "vitest";
import { compareSemver, isNewer, parseSemver } from "../src/services/semver";

describe("SemVer", () => {
  it("parst Versionen mit und ohne v", () => {
    expect(parseSemver("v1.2.3")).toMatchObject({ major: 1, minor: 2, patch: 3, pre: [] });
    expect(parseSemver("1.0.0-beta.2")?.pre).toEqual(["beta", "2"]);
    for (const bad of ["1.2", "abc", "", "1.2.3.4", "01.x.3"]) expect(parseSemver(bad)).toBeNull();
  });
  it("vergleicht nach semver.org", () => {
    const order = ["1.0.0-alpha", "1.0.0-alpha.1", "1.0.0-alpha.beta", "1.0.0-beta", "1.0.0-beta.2", "1.0.0-beta.11", "1.0.0-rc.1", "1.0.0", "1.0.1", "1.1.0", "2.0.0"];
    for (let i = 0; i < order.length - 1; i++) expect(compareSemver(order[i], order[i + 1])).toBe(-1);
    expect(compareSemver("v1.0.0", "1.0.0")).toBe(0);
  });
  it("gleiche oder niedrigere Version ist kein Update", () => {
    expect(isNewer("1.0.1", "1.0.0")).toBe(true);
    expect(isNewer("1.0.0", "1.0.0")).toBe(false);
    expect(isNewer("0.9.9", "1.0.0")).toBe(false);
    expect(isNewer("kaputt", "1.0.0")).toBe(false);
  });
});
