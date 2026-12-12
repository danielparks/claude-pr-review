#!/usr/bin/env node

// Runs between the diff check and Claude's turn: sets up the environment,
// renders the PR discussion, builds the allowed-tools list, fetches available
// labels, assembles the prompt within a size limit, and writes claude_args.
//
// Writes to $GITHUB_OUTPUT and $GITHUB_ENV/$GITHUB_PATH for subsequent steps.

import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rmdir,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { fetchAndWriteLabels } from "./lib/labels.js";
import {
  buildToolFor,
  renderInstallPlan,
  RENDER_REPO_URL,
} from "./lib/render-install.js";
import { assemblePrompt } from "./lib/prompt.js";
import { actionContext, writeOutput } from "./lib/util.js";

const execFileAsync = promisify(execFile);

async function run(command, ...args) {
  return await execFileAsync(command, args);
}

function shQuote(value) {
  return "'" + String(value).replace(/'/g, "'\\''") + "'";
}

// Run a command with its output going straight to the log.
function runVisible(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", ...options });
    child.on("error", reject);
    child.on("exit", (code, signal) => {
      if (code === 0) {
        resolve();
      } else {
        reject(
          new Error(
            `${command} ${args.join(" ")} failed (${signal ?? `exit ${code}`})`,
          ),
        );
      }
    });
  });
}

// Build `gh-pr-render` from the git ref `ref` in a new directory and return it.
async function buildRender(ref) {
  const base = await mkdtemp(
    join(process.env.RUNNER_TEMP || tmpdir(), "render-"),
  );
  const dir = join(base, "source");

  console.log(`Fetching gh-pr-render ${ref} from ${RENDER_REPO_URL}`);
  await run("git", "init", "-q", dir);
  await run(
    "git",
    "-C",
    dir,
    "fetch",
    "-q",
    "--depth",
    "1",
    RENDER_REPO_URL,
    ref,
  );
  await run("git", "-C", dir, "checkout", "-q", "FETCH_HEAD");

  const pkg = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
  const tool = buildToolFor(pkg);
  if (tool.name === "npm") {
    console.log(`Building gh-pr-render ${ref} with npm`);
    await runVisible("npm", ["install"], { cwd: dir });
    await runVisible("npm", ["run", "build"], { cwd: dir });
    return dir;
  }

  // Install pnpm somewhere other than `dir`, since npm would refuse to run
  // there.
  const toolDir = join(base, "pnpm");
  await mkdir(toolDir);
  // npm blocks dependency install scripts unless the project allows them, and
  // pnpm uses one to set up its native binary. We run pnpm anyway.
  await writeFile(
    join(toolDir, "package.json"),
    JSON.stringify({
      private: true,
      allowScripts: { [`pnpm@${tool.version}`]: true },
    }),
  );
  console.log(`Installing pnpm ${tool.version} to build gh-pr-render ${ref}`);
  await runVisible(
    "npm",
    ["install", "--no-audit", "--no-fund", `pnpm@${tool.version}`],
    { cwd: toolDir },
  );
  const pnpm = join(toolDir, "node_modules", ".bin", "pnpm");
  console.log(`Building gh-pr-render ${ref} with pnpm ${tool.version}`);
  await runVisible(pnpm, ["install", "--frozen-lockfile"], { cwd: dir });
  await runVisible(pnpm, ["run", "build"], { cwd: dir });
  return dir;
}

// Install `gh-pr-render` globally from the registry, or build it from a git ref.
async function installRender(version) {
  const plan = renderInstallPlan(version);
  if (plan.kind === "registry") {
    console.log(`Installing ${plan.spec}`);
    await runVisible("npm", ["install", "-g", plan.spec]);
    return;
  }

  // The global install symlinks to the build directory, so don't remove it.
  const dir = await buildRender(plan.ref);
  console.log(`Installing gh-pr-render ${plan.ref} globally`);
  await runVisible("npm", ["install", "-g", dir]);
}

// Create a symlink, overwriting an existing file/symlink if necessary
async function ensureSymlink(to, from) {
  const tempDir = await mkdtemp(from + ".");
  const temp = join(tempDir, "symlink");
  await symlink(to, temp);
  await rename(temp, from);
  await rmdir(tempDir);
}

async function main() {
  const { token, owner, repo, pr } = actionContext();
  const cliDir = process.env.CLI_DIR;
  const renderVersion = process.env.RENDER_VERSION;
  const labelsPatterns = process.env.AVAILABLE_LABELS_PATTERNS || "";
  const allowedTools = process.env.ALLOWED_TOOLS || "";

  // Make CLI_DIR and PR_NUMBER available to subsequent steps.
  await appendFile(
    process.env.GITHUB_ENV,
    `CLI_DIR=${cliDir}\nPR_NUMBER=${pr}\n`,
  );

  // Claude runs `pr-review`, not `pr-review.js`; a symlink in its own
  // directory keeps the other scripts in `cliDir` off `PATH`.
  const binDir = join(process.env.RUNNER_TEMP || tmpdir(), "pr-review-bin");
  await mkdir(binDir, { recursive: true });
  await ensureSymlink(join(cliDir, "pr-review.js"), join(binDir, "pr-review"));
  await appendFile(process.env.GITHUB_PATH, `${binDir}\n`);

  // Initialize the review queue and Claude's scratch directory.
  await run("node", `${cliDir}/pr-review.js`, "init");
  await mkdir("/tmp/pr-review-scratch", { recursive: true });

  // Install gh-pr-render and save its output for Claude's prompt.
  await installRender(renderVersion);
  const discussion = (await run("gh-pr-render", `${owner}/${repo}`, pr)).stdout;

  // Build the comma-separated allowed-tools list, stripping blank lines and
  // comment lines.
  const toolsList = allowedTools
    .split("\n")
    .filter((line) => !/^\s*(#.*)?$/.test(line))
    .join(",");

  // Fetch labels matching the operator's configured patterns and write them so
  // pr-review's label subcommands can enforce the allowlist.
  await fetchAndWriteLabels(token, owner, repo, labelsPatterns);

  const labels = labelsPatterns.trim()
    ? (await run("node", `${cliDir}/pr-review.js`, "list-available-labels"))
        .stdout
    : "";

  // Assemble the whole prompt here so its total size can be limited; see
  // `MAX_PROMPT_BYTES`. Whatever gets cut is saved in full for Claude to read.
  const paths = {
    discussion: "/tmp/pr-discussion.md",
    diffOfDiffs: "/tmp/pr-diff-of-diffs.md",
  };
  const parts = {
    header: `REPO: ${owner}/${repo}\nPR NUMBER: ${pr}`,
    prompt: process.env.PROMPT || "",
    additionalPrompt: process.env.ADDITIONAL_PROMPT || "",
    labels,
    diffOfDiffs: process.env.DIFF_SECTION || "",
    discussion,
  };
  const { text, shrunk } = assemblePrompt(parts, paths);
  for (const name of shrunk) {
    console.log(
      `Prompt too long; shortened ${name}, full text in ${paths[name]}`,
    );
    await writeFile(paths[name], parts[name].trimEnd() + "\n");
  }
  await writeOutput("prompt", text);

  // Build claude_args for claude-code-action.
  // claude-code-action parses claude_args with shell-quote, so each
  // interpolated value must be POSIX-shell-quoted (single-quoting with
  // each ' replaced by '\'').
  const mcpConfig = JSON.stringify({
    mcpServers: {
      "pr-review-permission-prompt": {
        command: "node",
        args: [`${cliDir}/pr-review-permission-prompt.js`],
      },
    },
  });

  // The app token that makes comments post as claude[bot] is revoked when the
  // Claude step finishes, so queued comments have to be swept from inside
  // Claude's process (hooks inherit its environment, like Bash calls do).
  // `action.yaml`'s later sweep step is only a fallback using a weaker token.
  const settings = JSON.stringify({
    hooks: {
      Stop: [
        {
          hooks: [
            {
              type: "command",
              command: `node ${shQuote(`${cliDir}/pr-review.js`)} sweep --downgrade-approval`,
            },
          ],
        },
      ],
    },
  });

  await writeOutput(
    "value",
    [
      "--settings",
      shQuote(settings),
      "--allowedTools",
      shQuote(toolsList),
      "--mcp-config",
      shQuote(mcpConfig),
      "--permission-prompt-tool",
      shQuote("mcp__pr-review-permission-prompt__check"),
    ].join(" "),
  );
}

main().catch((error) => {
  // If error resolves to multiple lines only the first line will be considered
  // an error, which is fine.
  console.error(`::error::${error}`);
  process.exit(1);
});
