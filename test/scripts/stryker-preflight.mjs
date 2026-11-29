/**
 * 突變測試前置檢查：Stryker 10 以 `dirent.isDirectory()` 收集 node_modules，junction 與 symlink 回傳 false，沙盒因此沒有 test/node_modules，vitest 以 ERR_MODULE_NOT_FOUND 失敗。
 * 用 lstat 判斷，不跟隨連結。
 */
import { lstatSync } from 'node:fs';
import { join } from 'node:path';

const REMEDIATION = 'Run `npm ci` in test/ to create a real node_modules directory.';

/**
 * 檢查 `<root>/test/node_modules` 是否為真實目錄。
 * @param {string} root 絕對的 repo 根目錄路徑
 * @param {{ isLinkAllowed?: boolean }} [options] `isLinkAllowed` 為 true 時連結也算通過（不跑 Stryker 的 `--plan` 只需要 vitest 能解析）；預設 false
 * @returns {{ ok: true } | { ok: false, message: string }} 通過回傳 `{ ok: true }`，否則回傳含補救說明的 message；永不拋出
 */
export function checkTestNodeModules(root, { isLinkAllowed = false } = {}) {
    let reason;
    try {
        const stat = lstatSync(join(root, 'test', 'node_modules'), { throwIfNoEntry: false });
        if (!stat) reason = 'test/node_modules is missing.';
        else if (isLinkAllowed && stat.isSymbolicLink()) return { ok: true };
        else if (!stat.isDirectory() || stat.isSymbolicLink()) reason = 'test/node_modules is a link or not a directory, and Stryker 10 does not copy a link into its sandbox.';
        else return { ok: true };
    } catch (err) {
        reason = `test/node_modules cannot be read (${err.code ?? err.message}).`;
    }
    return { ok: false, message: `${reason} ${REMEDIATION}` };
}
