# Change log

All notable changes to this project will be documented in this file.

## Release 2.2.0 (2026-12-26)

- Updated [gh-pr-render] to version 0.9.0 to include a new section showing PR checks statuses.
- For testing prereleases, `gh-pr-render-version` now also accepts a git branch, tag, or SHA.
- Updated review workflow example (and actual workflow) to only run Claude after other PR checks have succeeded.

[gh-pr-render]: https://github.com/danielparks/gh-pr-render

## Release 2.1.0 (2026-11-28)

### Workflow example: security

- Fixed the example response workflow’s trust check looking at the author of the issue or PR instead of the commenter on `issue_comment` events. Anyone could trigger Claude by commenting `@claude` on a trusted user’s issue or PR, while trusted users could not on third-party ones.
- Tightened the example review workflow’s permissions to only those required by the non-Claude steps. Claude has its own permissions granted by its app token.

### Bugfixes

- Namespaced the diff cache key prefix (`danielparks-claude-pr-review-diff-`) to avoid potential conflicts which could insert garbage into Claude’s prompt or incorrectly skip reviewing changes. This orphans existing caches, so each open PR’s next review will run unconditionally.
- Moved the cache directory out of the workspace to `$RUNNER_TEMP/danielparks-claude-pr-review-cache` so it can’t be picked up by later steps that scan or commit the checkout.
- Fixed the fallback `sweep` step failing because the Claude App token was revoked when the Claude step finished. Queued comments are now posted by a `Stop` hook while the token is still valid, and the fallback step uses the workflow token (so it posts as `github-actions[bot]`) and always downgrades approvals to comments.
- Capped the prompt to 100 KB to fix “Argument list too long” failures on PRs with a very long discussion or “Changes since last review” section. Only those sections are trimmed, and when they’re trimmed the full text is saved to a file in `/tmp` and the path is included in the elision message.
- If the prompt is too long without the discussion and “Changes since last review” sections, the action fails explicitly.
- Clarified the default prompt to ensure Claude always leaves an initial review, and always follows up when its requests are answered.

### Changes

- Moved the diff check from inline shell in `action.yaml` into a tested script (`cli/pr-diff-check`).
  - It now logs the merge base and the size and checksum of the current and previous diffs.
  - It now handles an empty PR diff explicitly. If GitHub reports changed files then it fails, otherwise it explicitly informs Claude the diff is empty.
- Updated [gh-pr-render] to version 0.8.0 to put limits on PR render size, including trimming diff context for inline comments.
- Rewrote the “Changes since last review” section that Claude sees on a re-review. It now groups changes by file, labels each with the enclosing function or section, and marks lines `<` (in the previous diff) and `>` (in the current diff) instead of using bare `diff` line numbers that referred to nothing in the repo. Files that appear or disappear are listed with their sizes. Output is capped — long groups, large files, and long file lists are truncated or summarized — so an earlier push that contained something huge can no longer make it larger than the PR itself.
- Switched to saving the raw PR diff in the cache rather than a normalized one, since the normalization function can change from version to version.

[gh-pr-render]: https://github.com/danielparks/gh-pr-render

## Release 2.0.0 (2026-11-07)

Major functional and usability improvements.

### Breaking changes

- Replaced `initial-review-prompt` and `re-review-prompt` inputs with a single `prompt` input with a default loosely based on the old example workflow. Claude now determines the current state of the PR from the discussion context, eliminating the fragile bot comment detection.
- Replaced [anthropics/claude-code-action]‘s `mcp__github_inline_comment__create_inline_comment` tool and the `gh` Bash tools for posting comments with a bundled `pr-review` CLI tool that Claude runs via its Bash tool. The `allowed-tools` default changed accordingly; configurations that override it will need to be updated.

### Bugfixes

- Removed “resolve” from prompt default; Claude cannot actually resolve comments with the GitHub REST API.
- Properly shell-quoted `allowed-tools` entries (and the new MCP config below) before passing them to [anthropics/claude-code-action]’s `claude_args`. A `"`, `` ` ``, or `$` in an allowed-tools entry could have broken out of the double quoting and injected extra CLI arguments.
- Updated response workflow example to use snake_case instead of kebab-case for [anthropics/claude-code-action] inputs.
- Updated response workflow example to set the commit author to `claude[bot]` instead of `github-actions[bot]`.

### Changes

- Added a bundled `pr-review` CLI tool so Claude can post inline comments as a single grouped GitHub review instead of one review per comment.
- Updated [gh-pr-render] to version 0.6.0 to render labels, reactions, milestones, etc. and to use blockquotes to ensure that content is distinct from structure. This version also limits the number of comments it renders, and can be used to view an inline thread on its own.
- Clarified prompt (previously example prompts) by combining instructions on how to submit comments with instructions on when to submit comments.
- Updated `allowed-tools` processing to strip `#` comment lines.
- Added `additional-allowed-tools` input that appends to default allowed tools list.
- Added `additional-prompt` input that appends to the default prompt.
- Added `available-labels` input that defines which labels Claude can add or remove (via the `pr-review` tool).
- Added `thinking-log-artifact-retention` input to trigger saving Claude’s thinking as a CI artifact. See the warning in README.md.
- Added input to configure [gh-pr-render] version.
- Added opt-in `pr-review` subcommands, none of which are in the default `allowed-tools` list:
  - `resolve-any-thread`: mark an inline comment thread resolved.
  - `resolve-my-thread`: mark an inline comment thread resolved. Fails if the thread was started by another user.
  - `hide-any-review`: minimize a stale top-level review as outdated.
  - `hide-my-review`: minimize a stale top-level review as outdated. Fails if the review was authored by another user.
  - `request-changes-review`: submit a review requesting changes.
  - `approve-review`: submit a review approving the changes. If there is a problem with the Claude run, or if we don’t get the `claude[bot]` token, then the review will be downgraded to a comment with a note.
- Added a `--permission-prompt-tool` MCP server (`cli/pr-review-permission-prompt`) so a tool call that falls outside `allowed-tools` gets a clear denial message instead of Claude Code’s generic one.
- Removed `bot-username` input (no longer needed).

[gh-pr-render]: https://github.com/danielparks/gh-pr-render
[anthropics/claude-code-action]: https://github.com/anthropics/claude-code-action

## Release 1.0.2 (2026-06-12)

- Fix [gh-pr-render] usage.

[gh-pr-render]: https://github.com/danielparks/gh-pr-render

## Release 1.0.1 (2026-06-12)

- Enable immutable releases.
- Fix generic heredoc delimiter that could be accidentally used within content.
- Pin [gh-pr-render] to version 0.2.0.

[gh-pr-render]: https://github.com/danielparks/gh-pr-render

## Release 1.0.0 (2026-05-28)

Initial release.
