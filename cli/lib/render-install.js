// Decides how to install `gh-pr-render` for a `gh-pr-render-version` value.
//
// Releases come from the npm registry. Anything else is a git ref (branch, tag,
// or SHA) that has to be fetched and compiled, since the package is TypeScript
// and has no `prepare` script to build it on install from git.

export const RENDER_REPO_URL = "https://github.com/danielparks/gh-pr-render";

const VERSION_RE = /^[0-9]+\.[0-9]+\.[0-9]+([-+][0-9A-Za-z.+-]+)?$/;
// Conservative superset of valid ref names. Forbids a leading `-` so the value
// can never be taken as an option by `git fetch`.
const REF_RE = /^[0-9A-Za-z_][0-9A-Za-z_./-]*$/;

export function renderInstallPlan(version) {
  if (version === "latest" || VERSION_RE.test(version)) {
    return { kind: "registry", spec: `gh-pr-render@${version}` };
  }
  if (!REF_RE.test(version)) {
    throw new Error(
      `Invalid gh-pr-render-version ${JSON.stringify(version)}: expected a ` +
        "version like 1.2.3, or a git branch, tag, or SHA",
    );
  }
  return { kind: "git", ref: version };
}

// Which package manager to build a checkout with. `npm` refuses to run in a
// project whose `devEngines.packageManager` names something else, so honor that
// field when it asks for pnpm, and otherwise fall back to npm.
export function buildToolFor(pkg) {
  let wanted = pkg?.devEngines?.packageManager;
  if (Array.isArray(wanted)) {
    wanted = wanted.find((entry) => entry?.name === "pnpm");
  }
  if (wanted?.name !== "pnpm") {
    return { name: "npm" };
  }
  if (!VERSION_RE.test(wanted.version ?? "")) {
    throw new Error(
      "gh-pr-render's devEngines.packageManager must name an exact pnpm " +
        `version, not ${JSON.stringify(wanted.version)}`,
    );
  }
  return { name: "pnpm", version: wanted.version };
}
