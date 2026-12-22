import { DelegateEvent, isPierceEvent } from './event.ts';

export type DelegateEventListener<T extends Event = Event> = (ev: DelegateEvent<T>) => void;

export interface Subscriber {
  selectors: string[] | undefined;

  /**
   * The function passed to on() or one(). Duplicate checks and off() compare this one.
   */
  handler: DelegateEventListener;

  /**
   * The function to call: the handler itself, or the wrapper one() puts around it.
   */
  listener: DelegateEventListener;
}

/**
 * Gets the next node up the tree in the order an event travels.
 * @param target - The event target to get the parent of.
 * @returns The assigned slot of a slotted node, the host of a shadow root, the window of a document, the parent of any other node, or null if none exists.
 */
const getParent = (target: EventTarget): EventTarget | null => {
  if (target instanceof ShadowRoot) {
    return target.host;
  }
  if (target instanceof Document) {
    return window;
  }
  if (target instanceof Element || target instanceof Text) {
    return target.assignedSlot ?? target.parentNode;
  }
  return target instanceof Node ? target.parentNode : null;
};

/**
 * Gets the node and its ancestors in the order an event travels.
 * @param target - The event target to start from.
 * @returns The node followed by its ancestors, or an empty array if the target is null.
 */
export const getTreePath = (target: EventTarget | null) => {
  const path = target ? [target] : [];

  // The loop also visits the nodes it appends, so it climbs until there is no parent left.
  for (const node of path) {
    const parent = getParent(node);

    if (parent) {
      path.push(parent);
    }
  }
  return path;
};

/**
 * Checks if the node is an element that matches the CSS selector.
 * @param node - The node to check against the selector.
 * @param selector - The CSS selector to match.
 * @returns True if the node matches the selector, false otherwise.
 */
const isMatch = (node: EventTarget, selector: string) => node instanceof Element && node.matches(selector);

/**
 * Checks if a node of the lineage matches the provided CSS selectors.
 * @param lineage - The nodes from the event target outward.
 * @param index - The index of the node to check. The nodes after it are its ancestors.
 * @param selectors - An array of CSS selector strings, innermost first. Each one after the first must match an ancestor of the element the previous one matched.
 * @returns True if the node matches the selectors, false otherwise.
 */
const matches = (lineage: EventTarget[], index: number, [innermost, ...outers]: string[]) => {
  if (!isMatch(lineage[index], innermost)) {
    return false;
  }

  // Walk up the ancestors, dropping the first remaining selector each time an ancestor matches it.
  const unmatched = lineage.slice(index + 1).reduce((rest, node) => {
    return rest.length > 0 && isMatch(node, rest[0]) ? rest.slice(1) : rest;
  }, outers);

  return unmatched.length === 0;
};

/**
 * Gets the nodes the event travels through, starting from its original target.
 * @param ev - The event object being dispatched.
 * @returns The path of the event. For an event sent by pierce(), the path from the source element is followed by the rest of the dispatched event's own path.
 */
const getEventPath = (ev: Event) => {
  const nativePath = ev.composedPath();

  if (!isPierceEvent(ev)) {
    return nativePath;
  }

  const { path } = ev.detail;
  const index = path.findIndex(node => nativePath.indexOf(node) >= 0);

  return index < 0 ? path : [...path.slice(0, index), ...nativePath.slice(nativePath.indexOf(path[index]))];
};

/**
 * Handles event delegation by processing subscribers based on target matching and event propagation.
 * @param ev - The event object that was triggered.
 * @param baseTarget - The base EventTarget for event delegation.
 * @param subscribers - An array of subscriber objects containing event listener information.
 */
export const handleEvent = (ev: Event, baseTarget: EventTarget, subscribers: Subscriber[]) => {
  const path = getEventPath(ev);
  // A >> chain can also match beyond the path: a non-composed event ends at its shadow root, but the host is still an ancestor.
  const lineage = [...path, ...getTreePath(getParent(path[path.length - 1]))];
  // A non-bubbling event is handled only at its target.
  const end = ev.bubbles ? path.indexOf(baseTarget) + 1 : 1;
  // The path does not reach the baseTarget when the source element was already detached at the time of the pierce() call.
  const targets = path.slice(0, end || path.length);

  // Settle every match before the first handler runs, so a handler that changes the DOM does not redirect the event.
  const matched = subscribers.map(({ selectors, listener }) => ({
    listener,
    // The innermost match. At the baseTarget only handlers without selectors run.
    target: targets.find((target, index) => {
      return target === baseTarget ? !selectors : selectors && matches(lineage, index, selectors);
    })
  }));

  for (const target of targets.filter(t => matched.some(m => m.target === t))) {
    const delegateEvent = new DelegateEvent(ev, target);

    for (const { listener } of matched.filter(m => m.target === target)) {
      listener.call(target, delegateEvent);
      if (delegateEvent.abort) {
        break;
      }
    }
    if (delegateEvent.stop) {
      break;
    }
  }
};

/**
 * Checks if the CSS selector is valid.
 * @param selector - The CSS selector to check.
 * @returns True if the selector is valid, false otherwise.
 */
const isValidSelector = (selector: string) => {
  try {
    document.createDocumentFragment().querySelector(selector);
    return true;
  } catch (e) {
    return false;
  }
};

/**
 * Parses a CSS selector string into an array of selectors.
 * @param selector - A CSS selector string that may contain multiple selectors separated by '>>'.
 * @returns An array of selectors in reverse order, or undefined if the selector is empty.
 * @throws SyntaxError if any selector is invalid.
 */
export const parseSelector = (selector: string | undefined) => {
  if (!selector) {
    return undefined;
  }

  const selectors = selector.split(' >> ').map(s => s.trim()).reverse();
  const invalid = selectors.find(s => !isValidSelector(s));

  if (invalid !== undefined) {
    throw new SyntaxError(`'${invalid}' is not a valid selector.`);
  }
  return selectors;
};

/**
 * Splits an event name into the native event type and whether it has the ':passive' suffix.
 * @param eventName - An event name that may end with ':passive'.
 * @returns A tuple of the native event type and the passive flag.
 */
export const parseEventName = (eventName: string) => {
  const passive = eventName.endsWith(':passive');

  return [passive ? eventName.slice(0, -':passive'.length) : eventName, passive] as const;
};

/**
 * Compares two arrays of selectors for equality.
 * @param a - First array of selectors.
 * @param b - Second array of selectors.
 * @returns True if both arrays are equal, false otherwise.
 */
export const compareSelectors = (a: string[] | undefined, b: string[] | undefined) => {
  if (a === undefined || b === undefined) {
    return a === b;
  }
  if (a.length !== b.length) {
    return false;
  }
  return a.every((val, i) => val === b[i]);
};
