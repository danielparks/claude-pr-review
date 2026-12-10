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
