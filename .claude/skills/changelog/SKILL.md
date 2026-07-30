---
name: changelog
description: Generate or update CHANGELOG.md from git history. Use when the user asks for a changelog, release notes, or wants to document recent changes before a release.
disable-model-invocation: true
allowed-tools: Bash(git log *) Bash(git tag *) Bash(git diff *)
---

## Recent commits since last tag
!`git log $(git describe --tags --abbrev=0 2>/dev/null)..HEAD --oneline 2>/dev/null || git log --oneline -20`

## Instructions

Using the commits above, update CHANGELOG.md following the Keep a Changelog format:

1. Add a new section at the top under `## [Unreleased]` (or a version number if the user specifies one)
2. Categorize each change into: Added, Changed, Fixed, Removed, Deprecated, Security
3. Write each entry as a concise, user-facing sentence (not a raw commit message)
4. Skip purely internal commits (e.g. "fix typo", "wip", merge commits) unless they're user-visible
5. If CHANGELOG.md doesn't exist yet, create it with the standard Keep a Changelog header