---
description: Bump the version and write the change down in the changelog
argument-hint: patch | minor | major — and what changed
---

Bump the extension's version: $ARGUMENTS

1. Read the current version from `src/manifest.json`.
2. Bump it as asked (`patch` for fixes, `minor` for new behaviour, `major` if the way it is used changes). Default to `patch` if unspecified.
3. Add the new entry at the top of `CHANGELOG.md`, in the same shape as the ones already there: which **failure** it fixes or which behaviour it adds, not just which file was touched.
4. Run `node scripts/validate.mjs` — it checks that the version is written down in the changelog, so it will fail if that is missing.
5. Commit with an imperative message in English.

Do not create the tag or the release: that is started from GitHub's Actions tab.
