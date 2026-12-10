import { describe, expect, it } from "vitest";
import { buildToolFor, renderInstallPlan } from "../lib/render-install.js";

describe("renderInstallPlan", () => {
  it.each(["0.8.0", "10.20.30", "1.0.0-rc.1", "latest"])(
    "installs %s from the registry",
    (version) => {
      expect(renderInstallPlan(version)).toEqual({
        kind: "registry",
        spec: `gh-pr-render@${version}`,
      });
    },
  );

  it.each(["main", "feature/foo", "v0.8.0", "0123abc", "a".repeat(40)])(
    "builds %s from git",
    (ref) => {
      expect(renderInstallPlan(ref)).toEqual({ kind: "git", ref });
    },
  );

  it.each(["", "--upload-pack=x", "-v", "a b", "a;b", "$(x)"])(
    "rejects %j",
    (value) => {
      expect(() => renderInstallPlan(value)).toThrow(/gh-pr-render-version/);
    },
  );
});

describe("buildToolFor", () => {
  const pm = (value) => ({ devEngines: { packageManager: value } });

  it("uses the pnpm version from devEngines", () => {
    expect(
      buildToolFor(
        pm({ name: "pnpm", version: "12.21.0", onFail: "download" }),
      ),
    ).toEqual({ name: "pnpm", version: "12.21.0" });
  });

  it("finds pnpm in an array of package managers", () => {
    expect(
      buildToolFor(
        pm([
          { name: "npm", version: "11.0.0" },
          { name: "pnpm", version: "10.1.0" },
        ]),
      ),
    ).toEqual({ name: "pnpm", version: "10.1.0" });
  });

  it.each([{}, pm(undefined), pm({ name: "npm", version: "11.0.0" })])(
    "falls back to npm for %j",
    (pkg) => {
      expect(buildToolFor(pkg)).toEqual({ name: "npm" });
    },
  );

  it.each(["^12.0.0", "latest", "", undefined, "1.0.0 --x"])(
    "rejects pnpm version %j",
    (version) => {
      expect(() => buildToolFor(pm({ name: "pnpm", version }))).toThrow(
        /exact pnpm version/,
      );
    },
  );
});
