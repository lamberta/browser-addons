// Shared by the tests, which run the built extension in Node: `npm test`
// builds it first.

const dist = new URL("../dist/firefox/", import.meta.url);

/** Imports a built file, such as `matching.js`. */
export const load = (file, options) =>
  import(new URL(file, dist).href, options);

/** Gives queued storage events, and the background page's replies, time. */
export const settle = (ms = 100) =>
  new Promise((resolve) => setTimeout(resolve, ms));

function event() {
  const listeners = [];
  return {
    listeners,
    addListener: (fn, filter) => listeners.push({ fn, filter }),
    fire: (...args) => listeners.forEach(({ fn }) => fn(...args)),
  };
}

/**
 * Installs an in-memory `browser` with just the APIs the extension calls, and
 * returns what the tests look at. It checks what the extension does, not what
 * Firefox does: `contains`, for one, only knows exact patterns.
 */
export function installBrowser({ store = {}, granted = [] } = {}) {
  const state = {
    store,
    /** The DNR ruleset. */
    dynamic: [],
    /** Alarm name → when it fires. */
    alarms: new Map(),
    /** Granted host patterns. */
    granted: new Set(granted),
    /** Tab ids, one per `tabs.reload` call. */
    reloads: [],
    optionsOpened: 0,
    /** How many times the DNR ruleset was written. */
    updates: 0,
  };
  const changed = event();
  const notify = (changes) =>
    queueMicrotask(() => changed.fire(changes, "local"));

  globalThis.browser = {
    storage: {
      onChanged: changed,
      local: {
        async get(key) {
          return key in store ? { [key]: structuredClone(store[key]) } : {};
        },
        async set(items) {
          const changes = {};
          for (const [key, value] of Object.entries(items)) {
            store[key] = structuredClone(value);
            changes[key] = { newValue: structuredClone(value) };
          }
          notify(changes);
        },
        async remove(key) {
          if (!(key in store)) return;
          delete store[key];
          notify({ [key]: {} });
        },
      },
    },
    declarativeNetRequest: {
      // Both wait a moment, so overlapping syncs really do overlap.
      async getDynamicRules() {
        await settle(5);
        return structuredClone(state.dynamic);
      },
      async updateDynamicRules({ removeRuleIds = [], addRules = [] }) {
        await settle(5);
        state.updates += 1;
        const next = state.dynamic.filter(
          (rule) => !removeRuleIds.includes(rule.id),
        );
        for (const rule of addRules) {
          if (next.some((other) => other.id === rule.id))
            throw new Error(`duplicate id ${rule.id}`);
          next.push(rule);
        }
        state.dynamic = next;
      },
    },
    permissions: {
      onAdded: event(),
      onRemoved: event(),
      async getAll() {
        return { origins: [...state.granted], permissions: [] };
      },
      async contains({ origins }) {
        return origins.every((origin) => state.granted.has(origin));
      },
      async request({ origins }) {
        for (const origin of origins) state.granted.add(origin);
        return true;
      },
      async remove({ origins }) {
        for (const origin of origins) state.granted.delete(origin);
        return true;
      },
    },
    runtime: {
      onInstalled: event(),
      getURL: (path) => new URL(path, "moz-extension://uuid/").href,
      async openOptionsPage() {
        state.optionsOpened += 1;
      },
    },
    tabs: {
      onUpdated: event(),
      onRemoved: event(),
      async reload(tabId) {
        state.reloads.push(tabId);
      },
    },
    action: { onClicked: event() },
    alarms: {
      onAlarm: event(),
      create: (name, { when }) => state.alarms.set(name, when),
      clear: async (name) => state.alarms.delete(name),
    },
  };
  return state;
}
