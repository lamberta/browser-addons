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

/** tabId → last URL handled. Lost, harmlessly, when the event page unloads. */
const lastHandled = new Map<number, string>();

async function handleUrlChange(tabId: number, url: string): Promise<void> {
  const previous = lastHandled.get(tabId);
  lastHandled.set(tabId, url);

  // We already forced a load of this exact URL and it came back unchanged, so
  // the network layer declined it — site switched off, or access revoked.
  // Asking again would reload forever.
  if (previous === url) return;

  const rules = activeRules(await getSites());
  if (rules.some((rule) => matchesUrl(rule.match, url))) {
    await browser.tabs.reload(tabId);
  }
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
  });
}
