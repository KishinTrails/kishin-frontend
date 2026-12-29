/**
 * memoryStorage.ts — A localStorage kept in memory, for the tests that need its content to last:
 * under Node 26 the test environment has none.
 */

/**
 * Creates an empty storage, to be given to `vi.stubGlobal("localStorage", …)`.
 *
 * @returns The storage
 */
export function memoryStorage(): Storage {
    const items = new Map<string, string>();
    return {
        get length() {
            return items.size;
        },
        clear: () => items.clear(),
        getItem: (key) => items.get(key) ?? null,
        key: (index) => [...items.keys()][index] ?? null,
        removeItem: (key) => void items.delete(key),
        setItem: (key, value) => void items.set(key, String(value)),
    };
}
