import { PAUSE_MINUTES } from "./sites.ts";
import { ask, must } from "./dom.ts";

const MINUTE = 60_000;

/** What a site's switch does once the choice is made. */
export interface SwitchActions {
  readonly on: () => void;
  /** Off until `resumeAt` (ms since the epoch), or for good when undefined. */
  readonly off: (resumeAt: number | undefined) => void;
}

/** "Turn youtube.com off?", with "turn it back on after 20 minutes" ticked. */
function askToTurnOff(
  row: HTMLElement,
  name: string,
  actions: SwitchActions,
): void {
  const later = document.createElement("input");
  later.type = "checkbox";
  later.checked = true;
  const label = document.createElement("label");
  label.append(later, `Turn it back on after ${PAUSE_MINUTES} minutes`);

  ask(row, {
    text: `Turn ${name} off?`,
    extra: [label],
    yes: "Turn off",
    no: "Keep it on",
    onYes: () =>
      actions.off(
        later.checked ? Date.now() + PAUSE_MINUTES * MINUTE : undefined,
      ),
  });
}

/**
 * Wires a site row's on/off switch, its `.site-enabled` checkbox. Turning a
 * site on is immediate. Turning it off asks first — a little friction — and by
 * default only pauses it. The actions store the change; the storage listener
 * re-renders the row.
 */
export function wireSiteSwitch(
  row: HTMLElement,
  name: string,
  enabled: boolean,
  actions: SwitchActions,
): void {
  const toggle = must<HTMLInputElement>(".site-enabled", row);
  toggle.checked = enabled;
  row.classList.toggle("is-off", !enabled);

  toggle.addEventListener("change", () => {
    if (toggle.checked) return actions.on();

    // Stays on until "Turn off" is chosen.
    toggle.checked = true;
    askToTurnOff(row, name, actions);
  });
}
