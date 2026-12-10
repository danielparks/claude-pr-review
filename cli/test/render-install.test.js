import { describe, expect, it } from "vitest";
import { renderInstallPlan } from "../lib/render-install.js";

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
