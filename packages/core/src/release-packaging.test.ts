import { existsSync, readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const root = new URL("../../../", import.meta.url);

for (const name of ["schema", "core", "adapter-canvas"]) {
  const dir = new URL(`packages/${name}/`, root);
  const manifest = JSON.parse(readFileSync(new URL("package.json", dir), "utf8")) as {
    license?: string;
    engines?: { node?: string };
    files?: string[];
    scripts?: { prepack?: string };
  };

  describe(`${name} release packaging`, () => {
    test("declares the license, runtime floor and published files", () => {
      expect(manifest.license).toBe("Apache-2.0");
      expect(manifest.engines?.node).toBe(">=20.19");
      expect(manifest.files).toEqual(["dist", "LICENSE", "NOTICE"]);
    });

    test("builds before packing and ships license files", () => {
      expect(Object.hasOwn(manifest, "prepack")).toBe(false);
      expect(manifest.scripts?.prepack).toBe("npm run build");
      expect(existsSync(new URL("LICENSE", dir))).toBe(true);
      expect(existsSync(new URL("NOTICE", dir))).toBe(true);
    });
  });
}
