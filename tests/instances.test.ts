import { describe, expect, it } from "vitest";
import { createInstance, loadAccount, loadInstances, parseInstances, saveAccount, saveInstances, slugify, validateInstanceName, type Instance } from "../src/services/instances";
import { memoryKV } from "../src/services/storage";

const inst = (id: string, name = id): Instance => ({ id, name, versionId: "1.21.1", loader: "vanilla", createdAt: 1 });

describe("Instanzen", () => {
  it("erzeugt gültige, eindeutige Ordnernamen (passend zur Prüfung in Rust)", () => {
    const valid = /^[a-z0-9][a-z0-9-]{0,39}$/;
    for (const n of ["Mein Survival", "Ünïcödé Welt!", "  --Test--  ", "★★★", "../../evil", "A".repeat(80), "1.21 Test"]) expect(slugify(n, [])).toMatch(valid);
    expect(slugify("Mein Survival", [])).toBe("mein-survival");
    expect(slugify("Mein Survival", ["mein-survival"])).toBe("mein-survival-2");
    expect(slugify("Mein Survival", ["mein-survival", "mein-survival-2"])).toBe("mein-survival-3");
    expect(slugify("★★★", [])).toBe("instanz");
  });
  it("prüft Namen", () => {
    const existing = [inst("a", "Survival")];
    expect(validateInstanceName("", existing)).toMatch(/Namen/);
    expect(validateInstanceName("x".repeat(41), existing)).toMatch(/40/);
    expect(validateInstanceName("a/b", existing)).toMatch(/unzulässig/);
    expect(validateInstanceName("survival", existing)).toMatch(/schon/);
    expect(validateInstanceName("Creative", existing)).toBeNull();
  });
  it("legt Instanzen an und speichert sie persistent", async () => {
    const kv = memoryKV();
    const a = createInstance("  Mein Survival ", "1.21.1", [], 5);
    expect(a).toEqual({ id: "mein-survival", name: "Mein Survival", versionId: "1.21.1", loader: "vanilla", createdAt: 5 });
    const b = createInstance("Mein  Survival!", "1.20.4", [a]);
    expect(b.id).toBe("mein-survival-2");
    await saveInstances([a, b], kv);
    expect((await loadInstances(kv)).map((i) => i.id)).toEqual(["mein-survival", "mein-survival-2"]);
  });
  it("verwirft beschädigte Einträge", () => {
    const raw = [inst("ok"), { id: "../x", name: "böse", versionId: "1" }, { id: "ok", name: "doppelt", versionId: "1" }, { id: "kein-name", versionId: "1" }, null, "x"];
    expect(parseInstances(raw).map((i) => i.id)).toEqual(["ok"]);
    expect(parseInstances("kaputt")).toEqual([]);
  });
  it("speichert nur den Anzeigenamen des Kontos (nie ein Token)", async () => {
    const kv = memoryKV();
    expect(await loadAccount(kv)).toBeNull();
    await saveAccount({ name: "Steve", uuid: "abc" }, kv);
    expect(await loadAccount(kv)).toEqual({ name: "Steve", uuid: "abc" });
    await saveAccount(null, kv);
    expect(await loadAccount(kv)).toBeNull();
  });
});
