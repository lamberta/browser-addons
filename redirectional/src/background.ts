import { getSites, onSitesChanged, setSites } from "./storage.ts";
import { syncDnrRules } from "./dnr.ts";
import { watchTabNavigation } from "./navigation.ts";
import { activeRules, nextResume, resumeDue } from "./sites.ts";
import type { Sites } from "./types.ts";

const RESUME_ALARM = "resume";

/** Logs failures to the background console, not as unhandled rejections. */
function run(work: Promise<void>): void {
  void work.catch((error: unknown) => console.error("Redirectional:", error));
}

/**
 * Brings the network layer, and the wake-up for the next paused site, in line
 * with storage.
 */
async function apply(sites: Sites): Promise<void> {
  const when = nextResume(sites);
  if (when === undefined) await browser.alarms.clear(RESUME_ALARM);
  else browser.alarms.create(RESUME_ALARM, { when });
  await syncDnrRules(activeRules(sites));
}

/**
 * Switches back on every site whose pause is over. The write comes back
 * through onSitesChanged.
 */
async function resumeDueSites(): Promise<void> {
  const sites = await getSites();
  const resumed = resumeDue(sites, Date.now());
  if (resumed !== sites) await setSites(resumed);
}

// Runs every time the event page starts, so a pause that ended while Firefox
// was closed is honoured. Dynamic DNR rules persist on their own; this keeps
// them in line with storage if anything ever drifts.
run(resumeDueSites().then(getSites).then(apply));

// Registered synchronously at the top level: those are the listeners Firefox
// remembers when it suspends the event page, and wakes it for.
onSitesChanged((sites) => run(apply(sites)));
browser.alarms.onAlarm.addListener(({ name }) => {
  if (name === RESUME_ALARM) run(resumeDueSites());
});
watchTabNavigation();

// The extension's button — in the Extensions menu unless pinned — has no
// popup; everything happens on the settings page.
browser.action.onClicked.addListener(() =>
  run(browser.runtime.openOptionsPage()),
);

// Nothing is active after installing, so open the settings page, where the
// suggestions are. A convenience only — nothing depends on it running.
browser.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") run(browser.runtime.openOptionsPage());
});
