/**
 * Marks the detail of an event sent by pierce(). Symbol.for() returns the same symbol to every copy of this library on the page,
 * so an event sent by a component that bundles its own copy is recognized too.
 */
export const PIERCE = Symbol.for('delegate:pierce');

export interface PierceDetail {
  [PIERCE]: true;
  nativeEvent: Event;
  target: EventTarget | null;

  /**
   * The source element and its ancestors at the time of the pierce() call.
   */
  path: EventTarget[];
  data: unknown;
}

/**
 * Type guard to check if the event was sent by pierce() or dispatch().
 * @param ev - The event to check.
 * @returns True if the event carries a PierceDetail, false otherwise.
 */
export const isPierceEvent = (ev: Event): ev is CustomEvent<PierceDetail> => {
  const detail: unknown = ev instanceof CustomEvent ? ev.detail : undefined;

  return typeof detail === 'object' && detail !== null && PIERCE in detail;
};

export class DelegateEvent<T extends Event = Event> {
  /**
   * @deprecated Use `nativeEvent` instead.
   */
  public readonly originalEvent: T;

  /**
   * The native event object.
   */
  public readonly nativeEvent: T;

  /**
   * The current target of the event.
   */
  public readonly currentTarget: EventTarget | null;

  /**
   * The delegate target of the event.
   */
  public readonly delegateTarget: EventTarget | null;

  /**
   * The original target of the event.
   */
  public readonly target: EventTarget | null;

  /**
   * The detail data associated with the event.
   */
  public readonly detail: unknown;

  private _stop: boolean;

  private _abort: boolean;

  private readonly _dispatchedEvent: Event;

  /**
   * Creates a new DelegateEvent instance.
   * @param ev - The event object that was triggered
   * @param delegateTarget - The delegate target associated with the event.
   */
  constructor (ev: T, delegateTarget: EventTarget | null) {
    if (isPierceEvent(ev)) {
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      this.originalEvent = this.nativeEvent = ev.detail.nativeEvent as T;
      this.target = ev.detail.target;
      this.detail = ev.detail.data;
    } else {
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      this.originalEvent = this.nativeEvent = ev;
      this.target = ev.composedPath()[0] ?? ev.target;
      if (ev instanceof CustomEvent) {
        this.detail = ev.detail;
      }
    }
    this.currentTarget = ev.currentTarget;
    this.delegateTarget = delegateTarget;
    this._stop = !ev.bubbles;
    this._abort = false;
    this._dispatchedEvent = ev;
  }

  /**
   * Prevents the default action of the event.
   */
  preventDefault () {
    this.nativeEvent.preventDefault();
  }

  /**
   * Stops the propagation of the event. A bubbling event does not reach the outer delegates and native listeners either.
   */
  stopPropagation () {
    this._stop = true;
    // A non-bubbling event is handled in the capture phase, where a native stop would keep it from its own target.
    if (this._dispatchedEvent.bubbles) {
      this._dispatchedEvent.stopPropagation();
    }
  }

  /**
   * Stops the propagation of the event and prevents any further listeners from being called.
   */
  stopImmediatePropagation () {
    this._abort = this._stop = true;
    if (this._dispatchedEvent.bubbles) {
      this._dispatchedEvent.stopImmediatePropagation();
    }
  }

  get stop () {
    return this._stop;
  }

  get abort () {
    return this._abort;
  }
}
