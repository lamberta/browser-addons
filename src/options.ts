import { getSites, onSitesChanged, setSites } from "./storage.ts";
import {
  missingOrigins,
  releaseUnusedOrigins,
  requestPermissions,
} from "./permissions.ts";
import { parseRule } from "./matching.ts";
import { offered, rulesOf } from "./suggestions.ts";
import { exportSites, importSites } from "./backup.ts";
import {
  allRules,
  clashes,
  switchOff,
  switchOn,
  withAdded,
  withImported,
  withoutRule,
  withoutSite,
} from "./sites.ts";
import { ask, must, wrappableUrl } from "./dom.ts";
import { wireSiteSwitch } from "./toggle.ts";
import type { Suggestion } from "./suggestions.ts";
import type { Rule, RuleDraft, Site, Sites } from "./types.ts";

const form = must<HTMLFormElement>("#add-form");
const matchInput = must<HTMLInputElement>("#match");
const actionSelect = must<HTMLSelectElement>("#action");
const targetInput = must<HTMLInputElement>("#target");
const targetField = must<HTMLElement>("#target-field");
const formError = must<HTMLElement>("#form-error");
const list = must<HTMLUListElement>("#sites");
const emptyNote = must<HTMLElement>("#empty");
const suggestionsSection = must<HTMLElement>("#suggestions");
const suggestionList = must<HTMLUListElement>("#suggestion-list");
const suggestionError = must<HTMLElement>("#suggestion-error");
const accessNotice = must<HTMLElement>("#access");
const accessHosts = must<HTMLElement>("#access-hosts");
const exportButton = must<HTMLButtonElement>("#export");
const importInput = must<HTMLInputElement>("#import-file");
const backupSection = must<HTMLElement>("#backup");
const backupMessage = must<HTMLElement>("#backup-message");

/** Matches the "block it" option's data-target in options.html. */
const BLOCK_PAGE = "/pages/blocked.html";

const template = <T extends Element>(id: string, selector: string): T =>
  must<T>(selector, must<HTMLTemplateElement>(id).content);
const siteTemplate = template<HTMLLIElement>("#site-template", ".site");
const ruleTemplate = template<HTMLLIElement>("#rule-template", ".rule");
const suggestionTemplate = template<HTMLLIElement>(
  "#suggestion-template",
  ".suggestion",
);

// Read once at start, then reassigned only by the storage listener, which fires
// for local writes too — so there is exactly one path by which this changes.
let sites: Sites = {};

function show(box: HTMLElement, message: string | null): void {
  box.textContent = message ?? "";
  box.hidden = message === null;
}

const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const count = (n: number): string => `${n} ${n === 1 ? "rule" : "rules"}`;

/**
 * Asks for access to the new rules' sites, then saves them, switching those
 * sites on. The permission request is the first await, so call this — never
 * await anything before it — straight from a click or submit: Firefox only
 * shows the prompt while the user gesture is still live.
 */
async function addRules(
  added: readonly Rule[],
  box: HTMLElement,
): Promise<boolean> {
  let granted: boolean;
  try {
    granted = await requestPermissions(...added);
  } catch (error) {
    show(box, `Firefox rejected that URL: ${describe(error)}`);
    return false;
  }
  if (!granted) {
    show(box, "Without access to that site, the rule can't run.");
    return false;
  }

  show(box, null);
  await setSites(withAdded(sites, added));
  return true;
}

/* -------------------------------------------------------------- suggestions */

function renderSuggestion(suggestion: Suggestion): HTMLLIElement {
  const node = suggestionTemplate.cloneNode(true) as HTMLLIElement;
  must<HTMLElement>(".suggestion-title", node).textContent = suggestion.title;
  must<HTMLElement>(".suggestion-description", node).textContent =
    suggestion.description;

  must<HTMLButtonElement>(".suggestion-add", node).addEventListener(
    "click",
    () => void addRules(rulesOf(suggestion), suggestionError),
  );
  return node;
}

function renderSuggestions(): void {
  const pending = offered(allRules(sites));
  suggestionList.replaceChildren(...pending.map(renderSuggestion));
  suggestionsSection.hidden = pending.length === 0;
}

/* ------------------------------------------------------------- custom rules */

/** Presets, "block it" included, carry their destination on the <option>. */
const preset = (): string | undefined =>
  actionSelect.selectedOptions[0]?.dataset["target"];

function readDraft(): RuleDraft {
  return { match: matchInput.value, target: preset() ?? targetInput.value };
}

actionSelect.addEventListener("change", () => {
  targetField.hidden = preset() !== undefined;
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const parsed = parseRule(readDraft());
  if (!parsed.ok) return show(formError, parsed.error);

  // One rule per address: two would leave it to Firefox which one applies.
  const { match } = parsed.value;
  if (allRules(sites).some((rule) => rule.match === match)) {
    return show(
      formError,
      `You already have a rule for ${match}. Delete it first to change where it goes.`,
    );
  }
  void addRules([parsed.value], formError).then((added) => {
    if (!added) return;
    form.reset();
    targetField.hidden = false;
  });
});

/* -------------------------------------------------------------- site access */

/** `*://*.youtube.com/*` → `*.youtube.com` */
const hostOf = (origin: string): string =>
  origin.replace(/^[^:]+:\/\/|\/\*$/g, "");

// Firefox lets you revoke site access at any time, which silently stops rules
// firing. Say so, and offer it back.
async function refreshAccess(): Promise<void> {
  const missing = await missingOrigins(allRules(sites));
  accessHosts.textContent = missing.map(hostOf).join(", ");
  accessNotice.hidden = missing.length === 0;
}

must<HTMLButtonElement>("#grant").addEventListener("click", () => {
  // Called, not awaited, for the same user-gesture reason as addRules.
  void requestPermissions(...allRules(sites));
});

// Also catches grants and revocations made in Firefox's add-ons manager.
browser.permissions.onAdded.addListener(() => void refreshAccess());
browser.permissions.onRemoved.addListener(() => void refreshAccess());

/* -------------------------------------------------------------------- sites */

// Sites expanded to show their rules. Kept here so a re-render after any
// change doesn't fold them all back up.
const openSites = new Set<string>();

const withoutScheme = (url: string): string => url.replace(/^https?:\/\//, "");

const timeOf = (ms: number): string =>
  new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** "4 rules", or "4 rules · back on at 3:45 PM" while paused. */
function statusOf(site: Site): string {
  const rules = count(site.rules.length);
  return site.resumeAt === undefined
    ? rules
    : `${rules} · back on at ${timeOf(site.resumeAt)}`;
}

/** Saves `next` and hands back site access no remaining rule needs. */
async function saveSites(next: Sites): Promise<void> {
  await setSites(next);
  await releaseUnusedOrigins(allRules(next));
}

function renderRule(rule: Rule): HTMLLIElement {
  const node = ruleTemplate.cloneNode(true) as HTMLLIElement;
  must<HTMLElement>(".rule-match", node).replaceChildren(
    ...wrappableUrl(rule.match),
  );

  const destination = must<HTMLElement>(".rule-dest", node);
  if (rule.target === BLOCK_PAGE) {
    destination.textContent = "blocked";
    destination.classList.add("is-block");
  } else {
    destination.replaceChildren(
      "→ ",
      ...wrappableUrl(withoutScheme(rule.target)),
    );
  }

  const remove = must<HTMLButtonElement>(".rule-delete", node);
  remove.setAttribute("aria-label", `Delete ${rule.match}`);
  remove.addEventListener(
    "click",
    () => void saveSites(withoutRule(sites, rule.match)),
  );
  return node;
}

function renderSite([name, site]: [string, Site]): HTMLLIElement {
  const node = siteTemplate.cloneNode(true) as HTMLLIElement;
  must<HTMLElement>(".site-name", node).textContent = name;
  must<HTMLElement>(".site-status", node).textContent = statusOf(site);
  must<HTMLElement>(".site-rules", node).replaceChildren(
    ...site.rules.map(renderRule),
  );

  const details = must<HTMLDetailsElement>("details", node);
  details.open = openSites.has(name);
  details.addEventListener("toggle", () => {
    if (details.open) openSites.add(name);
    else openSites.delete(name);
  });

  wireSiteSwitch(node, name, site.enabled, {
    on: () => void setSites(switchOn(sites, name)),
    off: (resumeAt) => void setSites(switchOff(sites, name, resumeAt)),
  });
  must<HTMLElement>(".site-enabled", node).setAttribute(
    "aria-label",
    `${name} on`,
  );

  // Asks first, since it takes every rule in the site with it.
  const remove = must<HTMLButtonElement>(".site-delete", node);
  remove.setAttribute("aria-label", `Delete ${name}`);
  remove.addEventListener("click", () =>
    ask(node, {
      text: `Delete ${name} and its ${count(site.rules.length)}?`,
      yes: "Delete",
      no: "Keep it",
      onYes: () => void saveSites(withoutSite(sites, name)),
    }),
  );

  return node;
}

function render(): void {
  const entries = Object.entries(sites);
  list.replaceChildren(...entries.map(renderSite));
  emptyNote.hidden = entries.length > 0;
  renderSuggestions();
  void refreshAccess();
}

/* ------------------------------------------------------------------- backup */

function report(message: string, isError = false): void {
  backupMessage.classList.toggle("error", isError);
  show(backupMessage, message);
}

exportButton.addEventListener("click", () => {
  // A plain download, so no `downloads` permission is needed.
  const link = document.createElement("a");
  const json = encodeURIComponent(exportSites(sites));
  link.href = `data:application/json;charset=utf-8,${json}`;
  link.download = "redirectional.json";
  document.body.append(link);
  link.click();
  link.remove();
});

must<HTMLButtonElement>("#import").addEventListener("click", () =>
  importInput.click(),
);

importInput.addEventListener("change", () => {
  const file = importInput.files?.[0];
  // Cleared so that choosing the same file again still fires "change".
  importInput.value = "";
  if (file === undefined) return;
  importFile(file).catch((error: unknown) => report(describe(error), true));
});

/** Whether the file's destinations should replace yours for `differing`. */
function askWhichToKeep(differing: readonly Rule[]): Promise<boolean> {
  const patterns = document.createElement("ul");
  patterns.className = "clashes";
  patterns.append(
    ...differing.map((rule) => {
      const item = document.createElement("li");
      item.append(...wrappableUrl(rule.match));
      return item;
    }),
  );

  return new Promise((resolve) =>
    ask(backupSection, {
      text: `The file sends ${count(differing.length)} you have somewhere else:`,
      extra: [patterns],
      yes: "Use the file's",
      no: "Keep mine",
      onYes: () => resolve(true),
      onNo: () => resolve(false),
    }),
  );
}

/**
 * Adds the file's rules to yours, asking which to keep where both have a
 * pattern with different destinations. A file that doesn't check out changes
 * nothing. Doesn't ask for site access: reading the file is async, so by the
 * time the sites are known Firefox no longer counts the click as a user
 * gesture. The access banner offers Grant instead.
 */
async function importFile(file: File): Promise<void> {
  // A new file drops any question left open about the last one.
  backupSection.querySelector(".ask")?.remove();
  const result = importSites(await file.text());
  if (!result.ok) return report(result.error, true);
  const incoming = result.value;

  show(backupMessage, null);
  const differing = clashes(sites, incoming);
  const useFile = differing.length > 0 && (await askWhichToKeep(differing));

  // Counted against the rules as they are now, after any wait for an answer.
  const have = new Set(allRules(sites).map((rule) => rule.match));
  const added = allRules(incoming).filter((rule) => !have.has(rule.match));
  const changed = clashes(sites, incoming).length;
  await setSites(withImported(sites, incoming, useFile));

  const parts = [
    added.length === 0
      ? "The file had no new rules."
      : `Added ${count(added.length)} from the file.`,
  ];
  if (changed > 0) {
    parts.push(
      useFile
        ? `Changed ${count(changed)} to the file's destinations.`
        : `Kept your ${count(changed)}.`,
    );
  }
  if ((await missingOrigins(added)).length > 0) {
    parts.push("Some sites need access: choose Grant access at the top.");
  }
  report(parts.join(" "));
}

/* -------------------------------------------------------------------- start */

onSitesChanged((next) => {
  sites = next;
  render();
});

sites = await getSites();
render();
