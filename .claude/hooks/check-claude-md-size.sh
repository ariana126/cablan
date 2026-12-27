#!/usr/bin/env bash
#
# PostToolUse check that keeps the CLAUDE.md files small. They are loaded into sessions whole, and
# grew several-fold when nothing noticed (docs/superpowers/specs/2026-12-27-claude-md-restructure-design.md).
#
# It warns and never blocks: a file being pruned is over its limit until the pruning is done.
# Covers the Write and Edit tools only, like the hooks beside it.
set -euo pipefail

path="$(jq -r '.tool_input.file_path // empty')"
[ "$(basename "$path")" = CLAUDE.md ] && [ -f "$path" ] || exit 0

# From the file, not CLAUDE_PROJECT_DIR: in a linked worktree that may name the main checkout.
root="$(git -C "$(dirname "$path")" rev-parse --show-toplevel 2>/dev/null)" || exit 0
rel="$(realpath --relative-to="$root" "$path")"

case "$rel" in
  */*/*) limit=15360 ;; # a module, a feature, an area
  */*) limit=25600 ;;   # a project
  *) limit=20480 ;;     # the root
esac

size="$(wc -c < "$path")"
[ "$size" -gt "$limit" ] || exit 0

jq -nc --arg rel "$rel" --arg size "$size" --arg limit "$limit" '{
  systemMessage: ($rel + " is " + $size + " bytes, over its limit of " + $limit),
  hookSpecificOutput: {
    hookEventName: "PostToolUse",
    additionalContext: ($rel + " is " + $size + " bytes, over its limit of " + $limit
      + ". Before finishing, prune it or split it by folder, following \"Keeping these files small\" in the root CLAUDE.md. Do not raise the limit without asking the owner.")
  }
}'
