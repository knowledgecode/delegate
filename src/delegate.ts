import { handleEvent, parseEventName, parseSelector, compareSelectors } from './common.ts';
import type { DelegateEventListener, Subscriber } from './common.ts';

export { DelegateEvent } from './event.ts';
export type { DelegateEventListener } from './common.ts';

type Target = Window | Document | Element | DocumentFragment;

type NativeEventName = keyof WindowEventMap | keyof DocumentEventMap;

type EventName = NativeEventName | (string & {});

type StripPassive<K extends string> = K extends `${infer Native}:passive` ? Native : K;

type EventType<K extends EventName> =
  StripPassive<K> extends keyof WindowEventMap
    ? WindowEventMap[StripPassive<K>]
    : StripPassive<K> extends keyof DocumentEventMap
      ? DocumentEventMap[StripPassive<K>]
      : Event;

interface PhaseListener {
  capture: boolean;
  listener: EventListener;
}

const delegatorCache = new WeakMap<Target, Delegate>();

/**
 * Separates the optional selector from the handler in the arguments of on(), one(), and off().
 * @param arg1 - CSS selector for delegation or event handler function.
 * @param arg2 - Event handler function.
 * @returns A tuple of the selector and the handler. The selector is empty when arg1 is the handler.
 */
const parseArgs = (
  arg1: string | DelegateEventListener | undefined,
  arg2: DelegateEventListener | undefined
): [string | undefined, DelegateEventListener | undefined] => {
  return typeof arg1 === 'function' ? ['', arg1] : [arg1, arg2];
};

export class Delegate {
  private readonly baseTarget: Target;

  private readonly listenerCache: Map<string, PhaseListener[]>;

  private readonly subscriberCache: Map<string, Subscriber[]>;

  /**
   * Creates a new delegate instance for the specified event target.
   * @param baseTarget - The base event target for delegation.
   */
  constructor (baseTarget: Target) {
    this.baseTarget = baseTarget;
    this.listenerCache = new Map();
    this.subscriberCache = new Map();
  }

  /**
   * Registers the native listeners for the specified event name.
   * @param eventName - Name of the event to listen for.
   */
  private attach (eventName: string) {
    const [type, passive] = parseEventName(eventName);
    const listeners = [true, false].map(capture => ({
      capture,
      listener: (ev: Event) => {
        const subsc = this.subscriberCache.get(eventName);

        // A bubbling event is handled in the bubble phase, so that inner delegates run first and can stop it.
        // A non-bubbling event is handled by the capture listener, which is called all along the event path.
        if (subsc && ev.bubbles !== capture) {
          handleEvent(ev, this.baseTarget, subsc);
        }
      }
    }));

    for (const { capture, listener } of listeners) {
      this.baseTarget.addEventListener(type, listener, { capture, passive });
    }
    this.listenerCache.set(eventName, listeners);
  }

  /**
   * Removes the subscribers and the native listeners for the specified event name.
   * @param eventName - Name of the event to remove.
   */
  private detach (eventName: string) {
    const [type] = parseEventName(eventName);

    for (const { capture, listener } of this.listenerCache.get(eventName) ?? []) {
      this.baseTarget.removeEventListener(type, listener, { capture });
    }
    this.listenerCache.delete(eventName);
    this.subscriberCache.delete(eventName);
  }

  /**
   * Adds a subscriber unless the same handler is already registered with the same event name and selector.
   * @param eventName - Name of the event to listen for.
   * @param selector - CSS selector for delegation.
   * @param handler - Event handler function passed by the caller.
   * @param listener - Function to call when the event matches.
   */
  private subscribe (
    eventName: string,
    selector: string | undefined,
    handler: DelegateEventListener,
    listener: DelegateEventListener
  ) {
    const selectors = parseSelector(selector);
    const subsc = this.subscriberCache.get(eventName) ?? [];

    if (!subsc.some(s => s.handler === handler && compareSelectors(s.selectors, selectors))) {
      // Replace the array rather than mutate it: a dispatch in progress keeps iterating the previous one.
      this.subscriberCache.set(eventName, [...subsc, { selectors, handler, listener }]);
      if (!this.listenerCache.has(eventName)) {
        this.attach(eventName);
      }
    }
  }

  /**
   * Keeps only the subscribers that satisfy the predicate, and removes the native listeners if none are left.
   * @param eventName - Name of the event to remove subscribers from.
   * @param predicate - Function that returns true for a subscriber to keep.
   */
  private retain (eventName: string, predicate: (subscriber: Subscriber) => boolean) {
    const subsc = (this.subscriberCache.get(eventName) ?? []).filter(predicate);

    if (subsc.length > 0) {
      this.subscriberCache.set(eventName, subsc);
    } else {
      this.detach(eventName);
    }
  }

  /**
   * Adds an event listener to the specified event with optional selector for delegation.
   * @param eventName - Name of the event to listen for.
   * @param selector - CSS selector for delegation.
   * @param handler - Event handler function to be executed.
   * @returns Current delegate instance for chaining.
   */
  on <TEventName extends EventName>(
    eventName: TEventName,
    selector: string,
    handler: DelegateEventListener<EventType<TEventName>>
  ): Delegate;

  /**
   * Adds an event listener to the specified event with optional selector for delegation.
   * @param eventName - Name of the event to listen for.
   * @param handler - Event handler function to be executed.
   * @returns Current delegate instance for chaining.
   */
  on <TEventName extends EventName>(
    eventName: TEventName,
    handler: DelegateEventListener<EventType<TEventName>>
  ): Delegate;

  /**
   * Adds an event listener to the specified event with optional selector for delegation.
   * @param eventName - Name of the event to listen for.
   * @param arg1 - CSS selector for delegation or event handler function.
   * @param [arg2] - Event handler function to be executed.
   * @returns Current delegate instance for chaining.
   */
  on (eventName: string, arg1: string | DelegateEventListener, arg2?: DelegateEventListener) {
    const [selector, handler] = parseArgs(arg1, arg2);

    if (handler) {
      this.subscribe(eventName, selector, handler, handler);
    }
    return this;
  }

  /**
   * Adds a one-time event listener that will be automatically removed after execution.
   * @param eventName - Name of the event to listen for.
   * @param selector - CSS selector for delegation.
   * @param handler - Event handler function to be executed once.
   * @returns Current delegate instance for chaining.
   */
  one <TEventName extends EventName>(
    eventName: TEventName,
    selector: string,
    handler: DelegateEventListener<EventType<TEventName>>
  ): Delegate;

  /**
   * Adds a one-time event listener that will be automatically removed after execution.
   * @param eventName - Name of the event to listen for.
   * @param handler - Event handler function to be executed once.
   * @returns Current delegate instance for chaining.
   */
  one <TEventName extends EventName>(
    eventName: TEventName,
    handler: DelegateEventListener<EventType<TEventName>>
  ): Delegate;

  /**
   * Adds a one-time event listener that will be automatically removed after execution.
   * @param eventName - Name of the event to listen for.
   * @param arg1 - CSS selector for delegation or event handler function.
   * @param [arg2] - Event handler function to be executed once.
   * @returns Current delegate instance for chaining.
   */
  one (eventName: string, arg1: string | DelegateEventListener, arg2?: DelegateEventListener) {
    const [selector, handler] = parseArgs(arg1, arg2);

    if (handler) {
      let called = false;
      const listener: DelegateEventListener = ev => {
        // An outer dispatch keeps iterating its own subscribers after a nested one has already called this handler.
        if (!called) {
          called = true;
          // Remove this registration only: the same handler may have been registered again during this dispatch.
          this.retain(eventName, s => s.listener !== listener);
          handler.call(ev.delegateTarget, ev);
        }
      };

      this.subscribe(eventName, selector, handler, listener);
    }
    return this;
  }

  /**
   * Removes all event listeners for the specified event, or for every event if omitted.
   * @param [eventName] - Name of the event to remove.
   * @returns Current delegate instance for chaining.
   */
  off (eventName?: EventName): Delegate;

  /**
   * Removes event listeners based on the specified parameters.
   * @param eventName - Name of the event to remove.
   * @param selector - CSS selector for delegation.
   * @param [handler] - Event handler function to remove.
   * @returns Current delegate instance for chaining.
   */
  off <TEventName extends EventName>(
    eventName: TEventName,
    selector: string | undefined,
    handler?: DelegateEventListener<EventType<TEventName>>
  ): Delegate;

  /**
   * Removes event listeners based on the specified parameters.
   * @param eventName - Name of the event to remove.
   * @param handler - Event handler function to remove.
   * @returns Current delegate instance for chaining.
   */
  off <TEventName extends EventName>(
    eventName: TEventName,
    handler: DelegateEventListener<EventType<TEventName>>
  ): Delegate;

  /**
   * Removes event listeners based on the specified parameters.
   * @param [eventName] - Name of the event to remove.
   * @param [arg1] - CSS selector for delegation or event handler function.
   * @param [arg2] - Event handler function to remove.
   * @returns Current delegate instance for chaining.
   */
  off (eventName?: string, arg1?: string | DelegateEventListener, arg2?: DelegateEventListener) {
    const [selector, handler] = parseArgs(arg1, arg2);

    if (typeof eventName === 'string') {
      const selectors = parseSelector(selector);
      // Keep a subscriber that differs from the specified selector or handler.
      this.retain(eventName, s => {
        return selector !== undefined && !compareSelectors(s.selectors, selectors) || !!handler && s.handler !== handler;
      });
    } else if (selector === undefined && !handler) {
      for (const name of this.listenerCache.keys()) {
        this.detach(name);
      }
    }
    return this;
  }

  /**
   * Clears all event listeners and removes this instance from the cache if it is the cached one.
   */
  clear () {
    this.off();
    if (delegatorCache.get(this.baseTarget) === this) {
      delegatorCache.delete(this.baseTarget);
    }
  }
}

/**
 * Creates or retrieves a delegate instance for the specified event target.
 * @param baseTarget - The base event target for delegation.
 * @returns A delegate instance for the specified event target.
 * @throws TypeError if the baseTarget is not a valid event target.
 */
export const delegate = (baseTarget: Target) => {
  if (!(
    baseTarget instanceof Window
    || baseTarget instanceof Document
    || baseTarget instanceof Element
    || baseTarget instanceof DocumentFragment
  )) {
    throw new TypeError('baseTarget is not a valid event target.');
  }
  return delegatorCache.get(baseTarget) ?? (() => {
    const delegator = new Delegate(baseTarget);
    delegatorCache.set(baseTarget, delegator);
    return delegator;
  })();
};
