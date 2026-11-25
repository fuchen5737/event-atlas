import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, test } from "vitest";

const root = new URL("../../../", import.meta.url);

beforeAll(() => {
  execFileSync("npm", ["run", "build"], { cwd: fileURLToPath(root), stdio: "pipe" });
}, 120_000);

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

    test("packs exactly the published file allowlist", () => {
      const output = execFileSync("npm", [
        "pack",
        "--dry-run",
        "--json",
        "--ignore-scripts",
        "--workspace",
        `@event-atlas/${name}`,
      ], { cwd: fileURLToPath(root), encoding: "utf8" });
      const [tarball] = JSON.parse(output) as Array<{ files: Array<{ path: string }> }>;
      const actual = tarball!.files.map((file) => file.path).sort();
      const expected = (name === "adapter-canvas"
        ? ["LICENSE", "NOTICE", "dist/index.d.ts", "dist/index.js", "dist/style.css", "package.json"]
        : ["LICENSE", "NOTICE", "dist/index.d.ts", "dist/index.js", "package.json"]
      ).sort();
      expect(actual).toEqual(expected);
    });

    test("builds before packing and ships license files", () => {
      expect(Object.hasOwn(manifest, "prepack")).toBe(false);
      expect(manifest.scripts?.prepack).toBe("npm run build");
      expect(existsSync(new URL("LICENSE", dir))).toBe(true);
      expect(existsSync(new URL("NOTICE", dir))).toBe(true);
    });
  });
}
