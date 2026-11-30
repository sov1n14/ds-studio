# Filesystem Links: Include a Link Whose Target Does Not Exist

**Cause**: issue #57 — `checkTestNodeModules(root, { isLinkAllowed: true })` in `test/scripts/stryker-preflight.mjs` judged `test/node_modules` with `lstat` only, so under `--plan` a link whose target was deleted passed the preflight and `--plan` then failed with a bare `ERR_MODULE_NOT_FOUND` instead of the `npm ci` remediation. The fixtures of `test/unit/stryker-scoped.node-modules-preflight.spec.js` (`makeRepo` kinds `dir`, `junction`, `symlink`, `missing`) created links only with live targets, so no case exercised a dangling link.

**Solution**: the preflight follows the link with `statSync` and passes only when the target exists and is a directory; a dangling link is reported as missing. `makeRepo` gains the kinds `dangling-junction` and `dangling-symlink`, and the spec adds a `checkTestNodeModules` case and a `--plan` case for each. On pre-fix code the two dangling-junction cases failed: the function returned `ok: true` and `--plan` printed a bare `ERR_MODULE_NOT_FOUND`. A machine that cannot create directory symlinks skips the dangling dir-symlink cases, so only the dangling-junction cases ran there.

**Prevention**: a test of code that inspects a filesystem link MUST include a link whose target does not exist, alongside the link whose target exists and the missing path, and MUST assert the same outcome for the dangling link as for the missing path when the code treats them alike.

**Check**: for each `lstat`, `readlink`, `isSymbolicLink` or `existsSync` call in the code under test, list the link fixtures and confirm one is dangling (create a link to a directory, then delete the directory). Then remove the link-following step from the code and confirm a test goes red.
