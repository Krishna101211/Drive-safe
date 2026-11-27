/**
 * Node 25+ ships its own localStorage global, which is undefined unless Node is started with --localstorage-file,
 * and it hides jsdom's. Give the tests a small in-memory one in that case. On Node 22 this does nothing.
 */
const ls = (globalThis as { localStorage?: Storage }).localStorage;
if (!ls || typeof ls.getItem !== 'function') {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
    clear: () => mem.clear(),
    key: (i: number) => [...mem.keys()][i] ?? null,
    get length() { return mem.size; },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true, writable: true });
}
