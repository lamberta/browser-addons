/**
 * A URL as text with line-break opportunities after each path slash and before
 * the query, so narrow screens wrap `…/feed/` + `subscriptions` rather than
 * splitting a word.
 */
export function wrappableUrl(url: string): (string | HTMLElement)[] {
  return url
    .split(/(?<=[^/]\/)(?!\/)|(?=\?)/)
    .flatMap((part, index) =>
      index === 0 ? [part] : [document.createElement("wbr"), part],
    );
}

/** querySelector, but it throws at load time instead of handing back null. */
export function must<T extends Element>(
  selector: string,
  root: ParentNode = document,
): T {
  const element = root.querySelector<T>(selector);
  if (element === null) throw new Error(`Missing element: ${selector}`);
  return element;
}
