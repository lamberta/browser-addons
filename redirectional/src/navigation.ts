import { getSites } from "./storage.ts";
import { activeRules } from "./sites.ts";
import { matchesUrl } from "./matching.ts";

/**
 * Detects in-app navigation and hands it back to the network layer.
 *
 * Instagram and YouTube are single-page apps: clicking "Reels" or "Shorts"
 * changes the URL with history.pushState and issues no network request, so
 * there is nothing for DNR to rewrite. Reloading turns that into a real
 * main_frame request for the pushed URL, which DNR then rewrites normally.
 *
 * So this module decides only *whether* a navigation is needed, never where it
 * goes. Rules, targets and blocked.html all stay the DNR layer's business.
 *
 * It is also self-scoping. On a cross-document navigation DNR rewrites the
 * request before it commits, so by the time we see the tab its URL is already
 * the destination and matches nothing. Only navigations DNR could not see leave
 * a matching URL sitting in the tab — exactly when this should fire.
 *
 * No permission of its own: Firefox exposes a tab's URL to extensions holding
 * host permissions for it, so this sees precisely the sites the rules cover.
 */

/**
 * A site can answer a redirect by putting the old address back in the page,
 * which this module would reload, and so on forever. Nobody taps one link this
 * often, this fast: a tab reloaded for the same address `MAX_RELOADS` times
 * running, each within `RUN_GAP_MS` of the one before, is looping, and the
 * next one is left alone. The page then stays where the site put it.
 */
const MAX_RELOADS = 5;
const RUN_GAP_MS = 10_000;

// Both are lost, harmlessly, when the event page unloads.
/** tabId → last URL handled. */
const lastHandled = new Map<number, string>();
/** tabId → the address last reloaded, how many times running, and when. */
const reloads = new Map<number, { url: string; count: number; at: number }>();

/** Counts a reload of `url` towards its run, unless the run is already full. */
function mayReload(tabId: number, url: string): boolean {
  const now = Date.now();
  const last = reloads.get(tabId);
  const count =
    last !== undefined && last.url === url && now - last.at < RUN_GAP_MS
      ? last.count + 1
      : 1;
  if (count > MAX_RELOADS) return false;

  reloads.set(tabId, { url, count, at: now });
  return true;
}

async function handleUrlChange(tabId: number, url: string): Promise<void> {
  const previous = lastHandled.get(tabId);
  lastHandled.set(tabId, url);

  // We already forced a load of this exact URL and it came back unchanged, so
  // the network layer declined it — site switched off, or access revoked.
  // Asking again would reload forever.
  if (previous === url) return;

  // Matched as DNR will see the reload's request: without its `#fragment`.
  const requested = url.replace(/#.*/s, "");
  const rules = activeRules(await getSites());
  if (!rules.some((rule) => matchesUrl(rule.match, requested))) return;

  if (mayReload(tabId, url)) await browser.tabs.reload(tabId);
}

/**
 * No `{ properties: ["url"] }` filter: Firefox for Android doesn't support it,
 * and passing one there breaks the listener.
 */
export function watchTabNavigation(): void {
  browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.url === undefined) return;

    void handleUrlChange(tabId, changeInfo.url).catch(() => {
      // Tab closed or navigated again mid-flight. Nothing to recover.
    });
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    lastHandled.delete(tabId);
    reloads.delete(tabId);
  });
}
