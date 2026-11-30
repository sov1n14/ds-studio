/**
 * test/scripts/stryker-scoped.mjs preflight on `<root>/test/node_modules`; the mechanism and the `checkTestNodeModules(root)` contract live in test/scripts/stryker-preflight.mjs.
 *
 * Requirement:
 *   1. `<root>/test/node_modules` is a real directory -> the preflight passes and the script proceeds to spawn Stryker as before.
 *   2. `<root>/test/node_modules` is a directory link (junction on Windows, symlink elsewhere) -> the script stops before spawning Stryker, exits non-zero, and prints the remediation of stryker-preflight.mjs (the message names test/node_modules and has a remediation clause starting with "Run" that names `npm ci` and test/).
 *   3. `<root>/test/node_modules` does not exist -> same outcome as 2.
 *   4. `--plan` runs no Stryker. With `<root>/test/node_modules` missing it still exits non-zero and prints the remediation of 2, also when the vitest config imports `vitest/config` as the real test/stryker-vitest*.config.js do, instead of a bare ERR_MODULE_NOT_FOUND. With a real directory or a directory link through which `vitest/config` resolves, it prints the plan and exits 0.
 *   5. `<root>/test/node_modules` is a dangling directory link (junction on Windows, symlink elsewhere, whose target was deleted) -> `checkTestNodeModules(root, { isLinkAllowed: true })` fails with the remediation of 2, as for a missing test/node_modules, while a link whose target exists passes under `isLinkAllowed: true`; `--plan` exits non-zero and prints that remediation instead of a bare ERR_MODULE_NOT_FOUND.
 *
 * The script-level cases run a copy of test/scripts inside a temp repo (the script derives ROOT from its own location) with a fake `npx` first on PATH, so no case ever starts a real Stryker run; the fake records that it was spawned.
 */
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const REAL_SCRIPTS = path.resolve(__dirname, '..', 'scripts');
const PREFLIGHT_PATH = path.join(REAL_SCRIPTS, 'stryker-preflight.mjs');
const IS_WINDOWS = process.platform === 'win32';
const FAKE_NPX_SENTINEL = 'FAKE_NPX_SENTINEL';

/** 'dir' 型 symlink 在 Windows 需要管理員或開發人員模式；不能建立時略過該案例（junction 案例仍涵蓋目錄連結）。 */
const canCreateDirSymlink = (() => {
    const probe = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'dss-symlink-probe-'));
    try {
        fs.symlinkSync(probe, path.join(probe, 'link'), 'dir');
        return true;
    } catch {
        return false;
    } finally {
        fs.rmSync(path.join(probe, 'link'), { force: true });
        fs.rmSync(probe, { recursive: true, force: true });
    }
})();

let tmpBase = null;

afterEach(() => {
    if (!tmpBase) return;
    const base = tmpBase;
    tmpBase = null;
    const nodeModules = path.join(base, 'repo', 'test', 'node_modules');
    // 先移除連結本身，再確認連結目標仍在，最後才刪整個暫存目錄
    if (fs.lstatSync(nodeModules, { throwIfNoEntry: false })?.isSymbolicLink()) fs.rmSync(nodeModules, { recursive: true, force: true });
    expect(fs.existsSync(path.join(base, 'store', 'sentinel.txt')), 'cleanup removed the link, not its target').toBe(true);
    fs.rmSync(base, { recursive: true, force: true });
});

/**
 * 建立 `<tmp>/repo`，其 test/node_modules 依 kind 為真實目錄、指向 `<tmp>/store` 的 junction 或 dir symlink、目標已刪除的懸空 junction 或 dir symlink，或不存在。
 * @param {'dir'|'junction'|'symlink'|'dangling-junction'|'dangling-symlink'|'missing'} kind
 */
function makeRepo(kind) {
    tmpBase = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'dss-stryker-preflight-'));
    const root = path.join(tmpBase, 'repo');
    const store = path.join(tmpBase, 'store');
    fs.mkdirSync(store);
    fs.writeFileSync(path.join(store, 'sentinel.txt'), 'link target');
    fs.mkdirSync(path.join(root, 'test'), { recursive: true });
    const nodeModules = path.join(root, 'test', 'node_modules');
    if (kind === 'dir') {
        fs.mkdirSync(nodeModules);
        fs.writeFileSync(path.join(nodeModules, '.package-lock.json'), '{}');
    } else if (kind === 'junction') fs.symlinkSync(store, nodeModules, 'junction');
    else if (kind === 'symlink') fs.symlinkSync(store, nodeModules, 'dir');
    else if (kind === 'dangling-junction' || kind === 'dangling-symlink') {
        // 先連到真實存在的目錄，再刪掉該目錄，留下懸空連結；store 與 sentinel 不受影響
        const gone = path.join(tmpBase, 'gone');
        fs.mkdirSync(gone);
        fs.symlinkSync(gone, nodeModules, kind === 'dangling-junction' ? 'junction' : 'dir');
        fs.rmSync(gone, { recursive: true, force: true });
    }
    const state = fs.lstatSync(nodeModules, { throwIfNoEntry: false });
    const isRealDir = Boolean(state?.isDirectory()) && !state.isSymbolicLink();
    const isLink = Boolean(state?.isSymbolicLink());
    const isDangling = kind === 'dangling-junction' || kind === 'dangling-symlink';
    expect({ isRealDir, isLink, exists: Boolean(state), resolves: fs.existsSync(nodeModules) }, `fixture test/node_modules is ${kind}`).toEqual({
        isRealDir: kind === 'dir',
        isLink: kind === 'junction' || kind === 'symlink' || isDangling,
        exists: kind !== 'missing',
        resolves: kind !== 'missing' && !isDangling,
    });
    return root;
}

async function loadCheck() {
    expect(fs.existsSync(PREFLIGHT_PATH), 'test/scripts/stryker-preflight.mjs does not exist').toBe(true);
    const mod = await import(/* @vite-ignore */ pathToFileURL(PREFLIGHT_PATH).href);
    expect(typeof mod.checkTestNodeModules, 'stryker-preflight.mjs exports a function checkTestNodeModules(root)').toBe('function');
    return mod.checkTestNodeModules;
}

/** 訊息要點名 test/node_modules，且有一個以 Run 開頭、要求在 test/ 執行 npm ci 的補救子句。 */
function expectRemediation(text) {
    expect(text, 'message names test/node_modules').toMatch(/test(?:\/|\x5c)node_modules/);
    const clause = /(?:^|[.:;!]\s+)(run\b[^\n]*npm ci[^\n]*)/im.exec(text);
    expect(clause, `a remediation clause starting with "Run" that names npm ci, in:\n${text}`).not.toBeNull();
    expect(clause[1], 'remediation says to run it in test/').toMatch(/\btest\b/);
}

describe('checkTestNodeModules(root)', () => {
    it('passes when test/node_modules is a real directory', async () => {
        const check = await loadCheck();
        const root = makeRepo('dir');
        expect(check(root).ok).toBe(true);
    });

    it.each([
        ['a junction (directory link)', 'junction'],
        ['missing', 'missing'],
    ])('fails with a test/node_modules + npm ci remediation when test/node_modules is %s', async (_label, kind) => {
        const check = await loadCheck();
        const root = makeRepo(kind);
        const result = check(root);
        expect(result.ok).toBe(false);
        expect(typeof result.message).toBe('string');
        expectRemediation(result.message);
    });

    it.skipIf(!canCreateDirSymlink)('fails with a test/node_modules + npm ci remediation when test/node_modules is a dir symlink', async () => {
        const check = await loadCheck();
        const result = check(makeRepo('symlink'));
        expect(result.ok).toBe(false);
        expectRemediation(result.message);
    });

    it('passes under isLinkAllowed: true when test/node_modules is a junction whose target exists', async () => {
        const check = await loadCheck();
        expect(check(makeRepo('junction'), { isLinkAllowed: true }).ok, 'a live directory link passes when links are allowed').toBe(true);
    });

    /** 允許連結時（--plan），目標已刪除的懸空連結要和 test/node_modules 不存在一樣失敗，並給同一個補救訊息。 */
    function expectDanglingLinkFails(check, kind) {
        const result = check(makeRepo(kind), { isLinkAllowed: true });
        expect(result.ok, `a ${kind} test/node_modules must not pass the preflight under isLinkAllowed: true`).toBe(false);
        expect(typeof result.message).toBe('string');
        expectRemediation(result.message);
    }

    it('fails with a test/node_modules + npm ci remediation under isLinkAllowed: true when test/node_modules is a dangling junction', async () => {
        expectDanglingLinkFails(await loadCheck(), 'dangling-junction');
    });

    it.skipIf(!canCreateDirSymlink)('fails with a test/node_modules + npm ci remediation under isLinkAllowed: true when test/node_modules is a dangling dir symlink', async () => {
        expectDanglingLinkFails(await loadCheck(), 'dangling-symlink');
    });
});

/**
 * 在 repo 內放一份 test/scripts 與能算出計畫的最小設定，並在 `<tmp>/fakebin` 放一個記錄自己被呼叫的假 npx。
 * 設定檔像真的 test/stryker-vitest.config.js 一樣從 `vitest/config` 匯入，原因見 test/scripts/stryker-scoped.mjs 的前置檢查註解。
 * 連結型 test/node_modules 的 vitest 替身經由連結寫進 `<tmp>/store`，所以設定檔的匯入經由連結解析。
 */
function makeScriptRepo(kind) {
    const root = makeRepo(kind);
    fs.cpSync(REAL_SCRIPTS, path.join(root, 'test', 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(root, 'test', 'package.json'), JSON.stringify({ type: 'module' }));
    fs.writeFileSync(path.join(root, 'test', 'stryker.config.json'), JSON.stringify({ mutate: ['utils/**/*.js'] }));
    fs.writeFileSync(path.join(root, 'test', 'stryker-vitest.config.js'), "import { defineConfig } from 'vitest/config';\nexport default defineConfig({ test: { exclude: [], setupFiles: [] } });\n");
    if (fs.existsSync(path.join(root, 'test', 'node_modules'))) {
        // 經由 test/node_modules（真實目錄或目標存在的連結）解析的最小 vitest 替身；不存在或懸空時不放替身
        const stub = path.join(root, 'test', 'node_modules', 'vitest');
        fs.mkdirSync(stub, { recursive: true });
        fs.writeFileSync(path.join(stub, 'package.json'), JSON.stringify({ name: 'vitest', type: 'module', exports: { './config': './config.js' } }));
        fs.writeFileSync(path.join(stub, 'config.js'), 'export const defineConfig = (config) => config;\n');
    }
    fs.mkdirSync(path.join(root, 'test', 'unit'));
    fs.writeFileSync(path.join(root, 'test', 'unit', 'answer.spec.js'), "import { answer } from '../../utils/answer.js';\nanswer();\n");
    fs.mkdirSync(path.join(root, 'utils'));
    fs.writeFileSync(path.join(root, 'utils', 'answer.js'), 'export function answer() { return 42; }\n');

    const fakeBin = path.join(tmpBase, 'fakebin');
    fs.mkdirSync(fakeBin);
    fs.writeFileSync(path.join(fakeBin, 'npx.cmd'), `@echo off\r\necho ${FAKE_NPX_SENTINEL} %*\r\necho spawned> "%FAKE_NPX_MARKER%"\r\nexit /b 0\r\n`);
    fs.writeFileSync(path.join(fakeBin, 'npx'), `#!/bin/sh\necho ${FAKE_NPX_SENTINEL} "$@"\necho spawned > "$FAKE_NPX_MARKER"\nexit 0\n`, { mode: 0o755 });
    const marker = path.join(tmpBase, 'npx-spawned.txt');
    const pathKey = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
    const env = { ...process.env, [pathKey]: `${fakeBin}${path.delimiter}${process.env[pathKey] ?? ''}`, FAKE_NPX_MARKER: marker };

    // 前置條件：以腳本相同的方式啟動 npx 時，解析到的是假 npx，否則不准往下跑（避免真的啟動 Stryker）
    const probe = spawnSync('npx', ['--version'], { cwd: root, env, encoding: 'utf8', shell: IS_WINDOWS, timeout: 30_000 });
    expect(`${probe.stdout ?? ''}`, 'precondition: the fake npx shadows the real one').toContain(FAKE_NPX_SENTINEL);
    fs.rmSync(marker, { force: true });

    const run = (args) => {
        const result = spawnSync(process.execPath, [path.join(root, 'test', 'scripts', 'stryker-scoped.mjs'), ...args], { cwd: root, env, encoding: 'utf8', timeout: 60_000 });
        const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
        console.info(`[stryker-scoped ${args.join(' ')} | test/node_modules=${kind}] exit=${result.status}\n${output}`);
        return { status: result.status, output, spawnedStryker: fs.existsSync(marker) };
    };
    return run;
}

describe('stryker-scoped.mjs preflight (script run in a temp repo, fake npx)', () => {
    it('proceeds to spawn Stryker when test/node_modules is a real directory', () => {
        const run = makeScriptRepo('dir');
        const { output, spawnedStryker } = run(['--files', 'utils/answer.js']);
        expect(spawnedStryker, 'Stryker (npx) was spawned').toBe(true);
        expect(output, 'no npm ci remediation for a real directory').not.toMatch(/npm ci/);
    });

    it.each([
        ['a junction (directory link)', 'junction'],
        ['missing', 'missing'],
    ])('stops before spawning Stryker, exits non-zero and prints the remediation when test/node_modules is %s', (_label, kind) => {
        const run = makeScriptRepo(kind);
        const { status, output, spawnedStryker } = run(['--files', 'utils/answer.js']);
        expect(spawnedStryker, 'Stryker (npx) must not be spawned').toBe(false);
        expect(status, 'non-zero exit').not.toBe(0);
        expectRemediation(output);
    });

    /** --plan 的計畫輸出：一個 mutate 檔、一個 spec，且不啟動 Stryker。 */
    function expectPlanPrinted({ status, output, spawnedStryker }) {
        expect(status, 'exit code of --plan').toBe(0);
        expect(output).toMatch(/^Mutate \(1\):\r?\nutils\/answer\.js/m);
        expect(output).toMatch(/^Specs \(1\):\r?\ntest\/unit\/answer\.spec\.js/m);
        expect(spawnedStryker, '--plan spawns no Stryker').toBe(false);
    }

    it.each([
        ['a real directory', 'dir'],
        ['a junction (directory link) through which vitest/config resolves', 'junction'],
    ])('--plan prints the plan and exits 0 when test/node_modules is %s', (_label, kind) => {
        const run = makeScriptRepo(kind);
        expectPlanPrinted(run(['--files', 'utils/answer.js', '--plan']));
    });

    it.skipIf(!canCreateDirSymlink)('--plan prints the plan and exits 0 when test/node_modules is a dir symlink through which vitest/config resolves', () => {
        const run = makeScriptRepo('symlink');
        expectPlanPrinted(run(['--files', 'utils/answer.js', '--plan']));
    });

    it('--plan exits non-zero and prints the npm ci remediation when test/node_modules is missing and the config imports vitest/config', () => {
        const run = makeScriptRepo('missing');
        const { status, output, spawnedStryker } = run(['--files', 'utils/answer.js', '--plan']);
        expect(spawnedStryker, '--plan spawns no Stryker').toBe(false);
        expect(status, 'non-zero exit').not.toBe(0);
        expectRemediation(output);
    });

    /** --plan 允許連結，但懸空連結要和 test/node_modules 不存在一樣：不啟動 Stryker、非零結束、印 npm ci 補救訊息，而非裸的 ERR_MODULE_NOT_FOUND。 */
    function expectPlanRemediation({ status, output, spawnedStryker }) {
        expect(spawnedStryker, '--plan spawns no Stryker').toBe(false);
        expect(output, 'the preflight remediation, not a bare ERR_MODULE_NOT_FOUND').not.toMatch(/ERR_MODULE_NOT_FOUND/);
        expect(status, 'non-zero exit').not.toBe(0);
        expectRemediation(output);
    }

    it('--plan exits non-zero and prints the npm ci remediation when test/node_modules is a dangling junction and the config imports vitest/config', () => {
        const run = makeScriptRepo('dangling-junction');
        expectPlanRemediation(run(['--files', 'utils/answer.js', '--plan']));
    });

    it.skipIf(!canCreateDirSymlink)('--plan exits non-zero and prints the npm ci remediation when test/node_modules is a dangling dir symlink and the config imports vitest/config', () => {
        const run = makeScriptRepo('dangling-symlink');
        expectPlanRemediation(run(['--files', 'utils/answer.js', '--plan']));
    });
});
