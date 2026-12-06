// @stryker-mutator/api INSTRUMENTER_CONSTANTS.NAMESPACE：插樁程式碼與 vitest-runner 共用的全域命名空間
const STRYKER_NAMESPACE = '__stryker__';

/**
 * Stryker 的變異切換與覆蓋記錄都讀寫插樁程式碼所在 realm 的 globalThis.__stryker__（instrumenter 預設命名空間）；vm context 有自己的 globalThis，不轉交時 context 內永遠看不到啟用中的變異體，覆蓋也記不回測試執行器。有值（Stryker 執行中）才轉交同一個物件，一般 vitest 執行不受影響。
 * 在 vm.createContext 之前或之後對同一個物件呼叫皆可；回傳 context 本身。
 */
export function forwardStrykerNamespace(context) {
    if (globalThis[STRYKER_NAMESPACE]) context[STRYKER_NAMESPACE] = globalThis[STRYKER_NAMESPACE];
    return context;
}
