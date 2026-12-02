---
description: Get everything ready to publish a version
---

Prepare the release of whatever version is in `src/manifest.json`:

1. `node scripts/validate.mjs`.
2. Check that the manifest's version has its own section in `CHANGELOG.md` and that no release with that tag exists yet.
3. Check that nothing is left uncommitted.

Then tell me exactly what to press on GitHub to publish it: **Actions** tab -> **Release** -> **Run workflow**. Remind me that the workflow takes the version from the manifest and fails on purpose if that release already exists.
