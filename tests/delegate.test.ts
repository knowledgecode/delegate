import { describe, it, expect, vi } from 'vitest';
import { delegate, Delegate, DelegateEvent, debounce, dispatch, throttle, pierce } from '@/index.ts';
import type { DelegateEventListener } from '@/index.ts';

describe('delegate', () => {
  it('should handle click events with selector', async () => {
    const result = new Promise(resolve => {
      delegate(document).on('click', '.div1', evt => {
        resolve(evt.nativeEvent.type);
      });
    });

    document.querySelector<HTMLElement>('.div1')?.click();

    expect(await result).toBe('click');
  });

  it('should handle click events without selector', async () => {
    const result = new Promise(resolve => {
      delegate(document.body).on('click', evt => {
        resolve(evt.nativeEvent.type);
      });
    });

    document.body.click();

    expect(await result).toBe('click');
  });

  it('should handle iframe load events', async () => {
    const result = new Promise(resolve => {
      const iframe = document.createElement('iframe');

      delegate(iframe).on('load', evt => {
        resolve(evt.nativeEvent.type);
      });
      iframe.src = 'data:text/html,<html><body>test</body></html>';
      document.body.appendChild(iframe);
    });

    expect(await result).toBe('load');
  });

  it('should execute one-time event listener only once', () => {
    const result = { counter: 0 };
    const div1 = document.querySelector<HTMLElement>('.div1');

    delegate(document).one('click', '.div1', () => {
      result.counter++;
    });
    div1?.click();
    div1?.click();

    expect(result.counter).toBe(1);
  });

  it('should call a one-time listener with the matched element as this', () => {
    const contexts: unknown[] = [];
    const div1 = document.querySelector<HTMLElement>('.div1');

    delegate(document).one('click', '.div1', function (this: unknown) {
      contexts.push(this);
    });
    div1?.querySelector<HTMLInputElement>(':scope > input')?.click();

    expect(contexts).toHaveLength(1);
    expect(contexts[0]).toBe(div1);
  });

  it('should remove a one-time listener by its original handler with off', () => {
    const result = { counter: 0 };
    const handler: DelegateEventListener<MouseEvent> = () => result.counter++;

    delegate(document)
      .one('click', '.div1', handler)
      .off('click', '.div1', handler);
    document.querySelector<HTMLElement>('.div1')?.click();

    expect(result.counter).toBe(0);
  });

  it('should register the same handler only once across on and one', () => {
    const calls: string[] = [];
    const twice = () => calls.push('one, one');
    const onFirst = () => calls.push('on, one');
    const oneFirst = () => calls.push('one, on');
    const div1 = document.querySelector<HTMLElement>('.div1');

    delegate(document)
      .one('click', '.div1', twice)
      .one('click', '.div1', twice)
      .on('click', '.div1', onFirst)
      .one('click', '.div1', onFirst)
      .one('click', '.div1', oneFirst)
      .on('click', '.div1', oneFirst);
    div1?.click();
    expect(calls).toEqual(['one, one', 'on, one', 'one, on']);

    div1?.click();
    expect(calls).toEqual(['one, one', 'on, one', 'one, on', 'on, one']);
  });

  it('should execute a one-time listener only once when an earlier handler dispatches the same event', () => {
    const result = { counter: 0 };
    const div1 = document.querySelector<HTMLElement>('.div1');
    const fire = () => div1?.dispatchEvent(new Event('nested', { bubbles: true }));
    let depth = 0;

    delegate(document)
      .on('nested', '.div1', () => {
        if (depth++ === 0) {
          fire();
        }
      })
      .one('nested', '.div1', () => result.counter++);
    fire();

    expect(result.counter).toBe(1);
  });

  it('should keep a handler that is registered again before its one-time registration runs', () => {
    const result = { counter: 0 };
    const div1 = document.querySelector<HTMLElement>('.div1');
    const handler = () => result.counter++;

    delegate(document)
      .one('click', '.div1', () => {
        delegate(document).off('click', '.div1', handler).on('click', '.div1', handler);
      })
      .one('click', '.div1', handler);
    div1?.click();
    div1?.click();

    expect(result.counter).toBe(2);
  });

  it('should allow a one-time listener to register itself again', () => {
    const result = { counter: 0 };
    const div1 = document.querySelector<HTMLElement>('.div1');
    const handler = () => {
      result.counter++;
      delegate(document).one('click', '.div1', handler);
    };

    delegate(document).one('click', '.div1', handler);
    div1?.click();
    div1?.click();

    expect(result.counter).toBe(2);
  });

  it('should remove specific event handler with off', () => {
    const result = { counter: 0 };
    const handler1 = () => result.counter++;
    const handler2 = () => result.counter++;

    delegate(document.body)
      .on('click', '.div1', handler1)
      .on('click', '.div1', handler2)
      .on('click', handler1)
      .off('click', '.div1', handler1);

    document.querySelector<HTMLElement>('.div1')?.click();

    expect(result.counter).toBe(2);
  });

  it('should remove all handlers for selector with off', () => {
    const result = { counter: 0 };
    const handler1 = () => result.counter++;
    const handler2 = () => result.counter++;

    delegate(document.body)
      .on('click', '.div1', handler1)
      .on('click', '.div1', handler2)
      .on('click', handler1)
      .off('click', '.div1');

    document.querySelector<HTMLElement>('.div1')?.click();

    expect(result.counter).toBe(1);
  });

  it('should remove specific handler without selector with off', () => {
    const result = { counter: 0 };
    const handler1 = () => result.counter++;
    const handler2 = () => result.counter++;

    delegate(document.body)
      .on('click', '.div1', handler1)
      .on('click', '.div1', handler2)
      .on('click', handler1)
      .off('click', handler1);

    document.querySelector<HTMLElement>('.div1')?.click();

    expect(result.counter).toBe(2);
  });

  it('should remove all handlers for event type with off', () => {
    const result = { counter: 0 };
    const handler1 = () => result.counter++;
    const handler2 = () => result.counter++;

    delegate(document.body)
      .on('click', '.div1', handler1)
      .on('click', handler2)
      .off('click');

    document.querySelector<HTMLElement>('.div1')?.click();

    expect(result.counter).toBe(0);
  });

  it('should remove all handlers with off', () => {
    const result = { counter: 0 };
    const handler1 = () => result.counter++;
    const handler2 = () => result.counter++;

    delegate(document.body)
      .on('click', '.div1', handler1)
      .on('click', handler2)
      .off();

    document.querySelector<HTMLElement>('.div1')?.click();

    expect(result.counter).toBe(0);
  });

  it('should remove nothing with off when a selector or a handler comes without an event name', () => {
    const result = { counter: 0 };
    const handler = () => result.counter++;

    delegate(document).on('click', '.div1', handler);
    // @ts-expect-error A selector requires an event name
    delegate(document).off(undefined, '.div1');
    // @ts-expect-error A handler requires an event name
    delegate(document).off(undefined, '.div1', handler);
    // @ts-expect-error A handler requires an event name
    delegate(document).off(undefined, handler);
    document.querySelector<HTMLElement>('.div1')?.click();

    expect(result.counter).toBe(1);
  });

  it('should remove only the handlers of the empty event name with off', () => {
    const calls: string[] = [];
    const div1 = document.querySelector<HTMLElement>('.div1');

    delegate(document)
      .on('click', '.div1', () => calls.push('click'))
      .on('', '.div1', () => calls.push('empty'))
      .off('');
    div1?.click();
    div1?.dispatchEvent(new Event('', { bubbles: true }));

    expect(calls).toEqual(['click']);
  });

  it('should handle preventDefault correctly', () => {
    const result = { counter: 0 };
    const handler1 = (evt: DelegateEvent) => {
      evt.preventDefault();
      result.counter++;
    };
    const handler2 = () => result.counter++;

    delegate(document)
      .on('click', 'input[type="checkbox"]', handler1)
      .on('change', 'input[type="checkbox"]', handler2);

    document.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();

    expect(result.counter).toBe(1);
  });

  it('should handle stopPropagation correctly', () => {
    const result = { counter: 0 };
    const handler1 = (evt: DelegateEvent) => {
      evt.stopPropagation();
      result.counter++;
    };
    const handler2 = () => result.counter++;

    delegate(document)
      .on('click', '.div1', handler1)
      .on('click', '.div2', handler2);

    document.querySelector<HTMLElement>('.div1')?.click();

    expect(result.counter).toBe(1);
  });

  it('should handle stopImmediatePropagation correctly', () => {
    const result = { counter: 0 };
    const handler1 = (evt: DelegateEvent) => {
      evt.stopImmediatePropagation();
      result.counter++;
    };
    const handler2 = () => result.counter++;

    delegate(document)
      .on('click', '.div1', handler1)
      .on('click', '.div1', handler2);

    document.querySelector<HTMLElement>('.div1')?.click();

    expect(result.counter).toBe(1);
  });

  it('should catch events that occur inside web components', () => {
    const result = { counter: 0 };
    const handler = () => result.counter++;

    delegate(document)
      .on('click', '.box1 >> button', handler)
      .on('click', '.box1 >> my-box2 >> button', handler)
      .on('click', '.box2 >> button', handler);

    document.querySelector<HTMLElement>('.box1')
      ?.shadowRoot?.querySelector<HTMLElement>('my-box2')
      ?.shadowRoot?.querySelector<HTMLButtonElement>('button')?.click();

    expect(result.counter).toBe(2);
  });

  it('should catch events dispatched from inside web components', () => {
    const result = { counter: 0 };
    const handler = () => result.counter++;

    delegate(document)
      .on('change', '.box1 >> input[type="checkbox"]', handler)
      .on('change', '.box1 >> my-box2 >> input[type="checkbox"]', handler)
      .on('change', '.box2 >> input[type="checkbox"]', handler);

    document.querySelector<HTMLElement>('.box1')
      ?.shadowRoot?.querySelector<HTMLElement>('my-box2')
      ?.shadowRoot?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();

    expect(result.counter).toBe(2);
  });

  it('should handle passive event listeners', () => {
    const result = { counter: 0 };
    const handler = () => result.counter++;

    delegate(document).on('touchstart:passive', '.div1', handler);

    const touchEvent = new TouchEvent('touchstart', { bubbles: true, cancelable: true });
    document.querySelector<HTMLElement>('.div1')?.dispatchEvent(touchEvent);

    expect(result.counter).toBe(1);
  });

  it('should handle passive listeners for an event name containing a colon', () => {
    const result = { counter: 0 };
    const event = new CustomEvent('my:event', { bubbles: true, cancelable: true });

    delegate(document).on('my:event:passive', '.div1', evt => {
      result.counter++;
      evt.preventDefault();
    });
    document.querySelector<HTMLElement>('.div1')?.dispatchEvent(event);

    expect(result.counter).toBe(1);
    expect(event.defaultPrevented).toBe(false);
  });

  it('should throw TypeError for invalid baseTarget', () => {
    expect(() => {
      // @ts-expect-error Testing invalid input
      delegate(null);
    }).toThrow(TypeError);

    expect(() => {
      // @ts-expect-error Testing invalid input
      delegate({});
    }).toThrow(TypeError);
  });

  it('should throw SyntaxError for invalid selector in on()', () => {
    expect(() => {
      delegate(document).on('click', '>>>invalid', () => {
        // Empty handler for testing
      });
    }).toThrow(SyntaxError);
  });

  it('should throw SyntaxError for invalid selector in off()', () => {
    expect(() => {
      delegate(document).off('click', '>>>invalid');
    }).toThrow(SyntaxError);
  });

  it('should reuse cached delegate instance', () => {
    const delegator1 = delegate(document);
    const delegator2 = delegate(document);

    expect(delegator1).toBe(delegator2);
  });

  it('should clear all event listeners and remove from cache', () => {
    const result = { counter: 0 };
    const handler = () => result.counter++;

    const delegator1 = delegate(document.body);
    delegator1.on('click', '.div1', handler);
    delegator1.clear();

    // After clear, a new delegator should be created
    const delegator2 = delegate(document.body);
    expect(delegator1).not.toBe(delegator2);

    // Event handlers should not fire after clear
    document.querySelector<HTMLElement>('.div1')?.click();
    expect(result.counter).toBe(0);
  });

  it('should keep the cached instance when another instance for the same target is cleared', () => {
    const cached = delegate(document.body);

    new Delegate(document.body).clear();

    expect(delegate(document.body)).toBe(cached);
  });

  it('should expose originalEvent property (deprecated)', async () => {
    const result = new Promise(resolve => {
      delegate(document).on('click', '.div1', evt => {
        // eslint-disable-next-line @typescript-eslint/no-deprecated
        resolve(evt.originalEvent.type);
      });
    });

    document.querySelector<HTMLElement>('.div1')?.click();

    expect(await result).toBe('click');
  });

  it('should expose stop and abort getters', async () => {
    const result = new Promise<{ stop: boolean; abort: boolean }>(resolve => {
      delegate(document).on('click', '.div1', evt => {
        evt.stopPropagation();
        resolve({ stop: evt.stop, abort: evt.abort });
      });
    });

    document.querySelector<HTMLElement>('.div1')?.click();

    const { stop, abort } = await result;
    expect(stop).toBe(true);
    expect(abort).toBe(false);
  });

  it('should set abort flag on stopImmediatePropagation', async () => {
    const result = new Promise<{ stop: boolean; abort: boolean }>(resolve => {
      delegate(document).on('click', '.div1', evt => {
        evt.stopImmediatePropagation();
        resolve({ stop: evt.stop, abort: evt.abort });
      });
    });

    document.querySelector<HTMLElement>('.div1')?.click();

    const { stop, abort } = await result;
    expect(stop).toBe(true);
    expect(abort).toBe(true);
  });

  it('should handle CustomEvent with detail', async () => {
    const testData = { message: 'test data' };
    const result = new Promise(resolve => {
      delegate(document).on('custom-event', '.div1', evt => {
        resolve(evt.detail);
      });
    });

    const customEvent = new CustomEvent('custom-event', {
      bubbles: true,
      detail: testData
    });
    document.querySelector<HTMLElement>('.div1')?.dispatchEvent(customEvent);

    expect(await result).toEqual(testData);
  });
});

describe('pierce', () => {
  it('should pierce event through shadow DOM boundary', async () => {
    const testData = { pierced: true };
    const box1 = document.querySelector<HTMLElement>('.box1');

    if (!box1) {
      throw new Error('Element not available');
    }

    const result = new Promise<unknown>(resolve => {
      box1.addEventListener('click', (evt) => {
        if (evt instanceof CustomEvent) {
          resolve((evt.detail as { data: unknown }).data);
        }
      });
    });

    const clickEvent = new MouseEvent('click', { bubbles: true });
    pierce(box1, clickEvent, testData);

    expect(await result).toEqual(testData);
  });

  it('should preserve event type when piercing', async () => {
    const box1 = document.querySelector<HTMLElement>('.box1');

    if (!box1) {
      throw new Error('Element not available');
    }

    const result = new Promise<string>(resolve => {
      box1.addEventListener('mousedown', (evt) => {
        resolve(evt.type);
      });
    });

    const mouseEvent = new MouseEvent('mousedown', { bubbles: true });
    pierce(box1, mouseEvent);

    expect(await result).toBe('mousedown');
  });

  it('should extract event type from DelegateEvent', () => {
    const box1 = document.querySelector<HTMLElement>('.box1');

    if (!box1) {
      throw new Error('Element not available');
    }

    let eventType = '';
    box1.addEventListener('test-event', (evt) => {
      eventType = evt.type;
    });

    const nativeEvent = new MouseEvent('test-event', { bubbles: true });
    const delegateEvent = new DelegateEvent(nativeEvent, box1);

    pierce(box1, delegateEvent);

    expect(eventType).toBe('test-event');
  });

  it('should not treat a CustomEvent with nativeEvent and target in its detail as pierced', () => {
    const events: DelegateEvent[] = [];
    const div1 = document.querySelector<HTMLElement>('.div1');
    const detail = { nativeEvent: 'mine', target: null, data: 1 };
    const event = new CustomEvent('custom-event', { bubbles: true, detail });

    delegate(document).on('custom-event', '.div1', evt => events.push(evt));
    div1?.dispatchEvent(event);

    expect(events).toHaveLength(1);
    expect(events[0].detail).toBe(detail);
    expect(events[0].nativeEvent).toBe(event);
    expect(events[0].target).toBe(div1);
  });
});

describe('debounce', () => {
  it('should debounce function calls', () => {
    vi.useFakeTimers();
    const result = { counter: 0, lastValue: '' };
    const handler = debounce((ev: Event) => {
      result.counter++;
      result.lastValue = ev.type;
    }, 100);

    const event1 = new Event('input');
    const event2 = new Event('input');
    const event3 = new Event('input');

    handler(event1);
    handler(event2);
    handler(event3);

    // Should not execute immediately
    expect(result.counter).toBe(0);

    // Fast forward time
    vi.advanceTimersByTime(100);

    // Should execute only once with the last event
    expect(result.counter).toBe(1);
    expect(result.lastValue).toBe('input');

    vi.useRealTimers();
  });

  it('should reset debounce timer on subsequent calls', () => {
    vi.useFakeTimers();
    const result = { counter: 0 };
    const handler = debounce(() => {
      result.counter++;
    }, 100);

    const event = new Event('input');

    handler(event);
    vi.advanceTimersByTime(50);
    handler(event);
    vi.advanceTimersByTime(50);
    handler(event);
    vi.advanceTimersByTime(50);

    // Should not execute yet
    expect(result.counter).toBe(0);

    vi.advanceTimersByTime(50);

    // Should execute once
    expect(result.counter).toBe(1);

    vi.useRealTimers();
  });

  it('should preserve this context in debounced function', () => {
    vi.useFakeTimers();
    const context = { value: 42, result: 0 };
    const handler = debounce(function (this: typeof context) {
      this.result = this.value;
    }, 100);

    const event = new Event('test');
    handler.call(context, event);

    vi.advanceTimersByTime(100);

    expect(context.result).toBe(42);

    vi.useRealTimers();
  });
});

describe('throttle', () => {
  it('should throttle function calls', () => {
    vi.useFakeTimers();
    const result = { counter: 0 };
    const handler = throttle(() => {
      result.counter++;
    }, 100);

    const event = new Event('scroll');

    handler(event);
    expect(result.counter).toBe(1);

    handler(event);
    handler(event);
    expect(result.counter).toBe(1);

    vi.advanceTimersByTime(100);
    handler(event);
    expect(result.counter).toBe(2);

    vi.useRealTimers();
  });

  it('should execute immediately on first call', () => {
    vi.useFakeTimers();
    const result = { counter: 0, firstCallTime: 0 };
    const handler = throttle(() => {
      result.counter++;
      result.firstCallTime = Date.now();
    }, 100);

    const event = new Event('resize');
    const startTime = Date.now();

    handler(event);

    expect(result.counter).toBe(1);
    expect(result.firstCallTime).toBe(startTime);

    vi.useRealTimers();
  });

  it('should preserve this context in throttled function', () => {
    vi.useFakeTimers();
    const context = { value: 99, result: 0 };
    const handler = throttle(function (this: typeof context) {
      this.result = this.value;
    }, 100);

    const event = new Event('test');
    handler.call(context, event);

    expect(context.result).toBe(99);

    vi.useRealTimers();
  });

  it('should allow execution after interval passes', () => {
    vi.useFakeTimers();
    const result = { counter: 0 };
    const handler = throttle(() => {
      result.counter++;
    }, 100);

    const event = new Event('mousemove');

    handler(event);
    expect(result.counter).toBe(1);

    vi.advanceTimersByTime(50);
    handler(event);
    expect(result.counter).toBe(1);

    vi.advanceTimersByTime(50);
    handler(event);
    expect(result.counter).toBe(2);

    vi.advanceTimersByTime(100);
    handler(event);
    expect(result.counter).toBe(3);

    vi.useRealTimers();
  });
});

describe('event traversal', () => {
  const box1Root = () => document.querySelector<HTMLElement>('.box1')?.shadowRoot;
  const box1Button = () => box1Root()?.querySelector<HTMLButtonElement>('button');

  it('should match a descendant of an element base', () => {
    const result = { counter: 0 };
    const div1 = document.querySelector<HTMLElement>('.div1');

    if (!div1) {
      throw new Error('Element not available');
    }

    delegate(div1).on('click', 'input', () => result.counter++);
    div1.querySelector<HTMLInputElement>(':scope > input')?.click();

    expect(result.counter).toBe(1);
  });

  it('should not match outside a shadow root base', () => {
    const result = { counter: 0 };
    const root = box1Root();

    if (!root) {
      throw new Error('Element not available');
    }

    delegate(root).on('click', '.div1', () => result.counter++);
    box1Button()?.click();

    expect(result.counter).toBe(0);
  });

  it('should call a no-selector handler on a shadow root base', () => {
    const result = { counter: 0 };
    const root = box1Root();

    if (!root) {
      throw new Error('Element not available');
    }

    delegate(root).on('click', () => result.counter++);
    box1Button()?.click();

    expect(result.counter).toBe(1);
  });

  it('should remove a handler by a >> selector with off', () => {
    const result = { counter: 0 };

    delegate(document)
      .on('click', '.box1 >> button', () => result.counter++)
      .off('click', '.box1 >> button');
    box1Button()?.click();

    expect(result.counter).toBe(0);
  });

  it('should reach a light DOM ancestor selector from inside a shadow tree', () => {
    const result = { counter: 0 };

    delegate(document).on('click', '.div1', () => result.counter++);
    box1Button()?.click();

    expect(result.counter).toBe(1);
  });

  it('should match the shadow host selector from inside its shadow tree', () => {
    const result = { counter: 0 };

    delegate(document).on('click', '.box1', () => result.counter++);
    box1Button()?.click();

    expect(result.counter).toBe(1);
  });

  it('should call a no-selector handler on document for clicks inside a shadow tree', () => {
    const result = { counter: 0 };

    delegate(document).on('click', () => result.counter++);
    box1Button()?.click();

    expect(result.counter).toBe(1);
  });

  it('should call a no-selector handler on body for clicks inside a shadow tree', () => {
    const result = { counter: 0 };

    delegate(document.body).on('click', () => result.counter++);
    box1Button()?.click();

    expect(result.counter).toBe(1);
  });

  it('should not match an ancestor outside an element base', () => {
    const result = { counter: 0 };
    const div1 = document.querySelector<HTMLElement>('.div1');

    if (!div1) {
      throw new Error('Element not available');
    }

    delegate(div1).on('click', '.div2', () => result.counter++);
    div1.querySelector<HTMLInputElement>(':scope > input')?.click();

    expect(result.counter).toBe(0);
  });

  it('should not match the element base itself', () => {
    const result = { counter: 0 };
    const div1 = document.querySelector<HTMLElement>('.div1');

    if (!div1) {
      throw new Error('Element not available');
    }

    delegate(div1).on('click', '.div1', () => result.counter++);
    div1.querySelector<HTMLInputElement>(':scope > input')?.click();

    expect(result.counter).toBe(0);
  });

  it('should require every selector of a >> chain in the light DOM', () => {
    const result = { counter: 0 };

    delegate(document).on('click', '.nonexistent >> .div1 >> input', () => result.counter++);
    document.querySelector<HTMLInputElement>('.div1 > input')?.click();

    expect(result.counter).toBe(0);
  });

  it('should match the outer selectors of a >> chain in order', () => {
    const calls: string[] = [];

    delegate(document)
      .on('click', '.div1 >> .div2 >> button', () => calls.push('reversed'))
      .on('click', '.div2 >> .div1 >> button', () => calls.push('ordered'));
    box1Button()?.click();

    expect(calls).toEqual(['ordered']);
  });

  it('should match an outer selector of a >> chain in the same shadow tree', () => {
    const result = { counter: 0 };

    delegate(document).on('click', 'div:not([class]) >> .check1', () => result.counter++);
    box1Root()?.querySelector<HTMLInputElement>('.check1')?.click();

    expect(result.counter).toBe(1);
  });

  it('should not match one element with two selectors of a >> chain', () => {
    const result = { counter: 0 };

    delegate(document).on('click', '.div1 >> div.div1', () => result.counter++);
    document.querySelector<HTMLElement>('.div1')?.click();

    expect(result.counter).toBe(0);
  });

  it('should follow the slot that a slotted element is assigned to', () => {
    const calls: string[] = [];
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });

    host.className = 'host';
    host.innerHTML = '<button>slotted</button>';
    root.innerHTML = '<section class="frame"><slot></slot></section>';
    document.body.append(host);

    delegate(root)
      .on('click', '.host', () => calls.push('host'))
      .on('click', '.frame', () => calls.push('frame'))
      .on('click', '.frame >> button', () => calls.push('frame >> button'))
      .on('click', () => calls.push('root'));
    host.querySelector('button')?.click();

    expect(calls).toEqual(['frame >> button', 'frame', 'root']);
  });

  it('should match a >> chain through the slot of a closed shadow tree', () => {
    const calls: string[] = [];
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });

    host.innerHTML = '<button>slotted</button>';
    root.innerHTML = '<section class="frame"><slot></slot></section>';
    document.body.append(host);

    delegate(root).on('click', '.frame >> button', () => calls.push('inside'));
    delegate(document).on('click', '.frame >> button', () => calls.push('outside'));
    host.querySelector('button')?.click();

    expect(calls).toEqual(['inside']);
  });

  it('should handle an event in a very deep tree', () => {
    const calls: string[] = [];
    const root = document.createElement('div');
    const leaf = Array.from({ length: 20000 }).reduce<HTMLElement>(parent => {
      return parent.appendChild(document.createElement('div'));
    }, root);

    leaf.className = 'leaf';
    delegate(root)
      .on('deep', '.leaf', () => calls.push('leaf'))
      .on('deep', '.none >> .leaf', () => calls.push('none'))
      .on('deep', () => calls.push('root'));
    leaf.dispatchEvent(new Event('deep', { bubbles: true }));

    expect(calls).toEqual(['leaf', 'root']);
  });

  it('should call the handlers of the window for an event forwarded to it', () => {
    const calls: string[] = [];
    const div1 = document.querySelector<HTMLElement>('.div1');

    delegate(window)
      .on('forwarded', '.div1', () => calls.push('div1'))
      .on('forwarded', () => calls.push('window'));
    div1?.addEventListener('click', evt => {
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      dispatch(window, 'forwarded', evt);
    });
    div1?.click();

    expect(calls).toEqual(['div1', 'window']);
  });

  it('should call the ancestor handlers after a handler removes the element', () => {
    const calls: string[] = [];

    delegate(document)
      .on('click', '.div1', evt => {
        calls.push('div1');
        (evt.delegateTarget as Element).remove();
      })
      .on('click', '.div2', () => calls.push('div2'))
      .on('click', () => calls.push('document'));
    document.querySelector<HTMLElement>('.div1')?.click();

    expect(calls).toEqual(['div1', 'div2', 'document']);
  });

  it('should keep to the original path after a handler moves the element', () => {
    const calls: string[] = [];
    const aside = document.createElement('aside');

    document.body.append(aside);
    delegate(document)
      .on('click', '.div1', evt => {
        calls.push('div1');
        aside.append(evt.delegateTarget as Element);
      })
      .on('click', 'aside', () => calls.push('aside'))
      .on('click', '.div2', () => calls.push('div2'));
    document.querySelector<HTMLElement>('.div1')?.click();

    expect(calls).toEqual(['div1', 'div2']);
  });

  it('should call a handler only for the innermost element that matches its selector', () => {
    const targets: unknown[] = [];
    const div1 = document.querySelector<HTMLElement>('.div1');

    delegate(document).on('click', 'div', evt => targets.push(evt.delegateTarget));
    div1?.click();

    expect(targets).toEqual([div1]);
  });

  it('should not call a handler added during the same dispatch', () => {
    const result = { counter: 0 };
    const handler = () => result.counter++;
    const div1 = document.querySelector<HTMLElement>('.div1');

    delegate(document).on('click', '.div1', () => {
      delegate(document).on('click', '.div2', handler);
    });
    div1?.click();
    expect(result.counter).toBe(0);

    div1?.click();
    expect(result.counter).toBe(1);
  });

  it('should pierce an event after its dispatch has finished', () => {
    vi.useFakeTimers();
    const result = { counter: 0 };
    const box1 = document.querySelector<HTMLElement>('.box1');
    const root = box1Root();

    if (!box1 || !root) {
      throw new Error('Element not available');
    }

    delegate(root).on('change', '.check1', debounce((evt: DelegateEvent) => {
      pierce(box1, evt);
    }, 100));
    delegate(document).on('change', '.box1 >> .check1', () => result.counter++);
    root.querySelector<HTMLInputElement>('.check1')?.click();
    vi.advanceTimersByTime(100);

    expect(result.counter).toBe(1);

    vi.useRealTimers();
  });

  it('should reach a selector from a text node target', () => {
    const result = { counter: 0 };
    const text = document.querySelector<HTMLElement>('.div1')?.firstChild;

    if (!(text instanceof Text)) {
      throw new Error('Element not available');
    }

    delegate(document).on('click', '.div1', () => result.counter++);
    text.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(result.counter).toBe(1);
  });
});

describe('event propagation', () => {
  const setup = () => {
    const outer = document.querySelector<HTMLElement>('.div2');
    const inner = document.querySelector<HTMLElement>('.div1');
    const input = document.querySelector<HTMLInputElement>('.div1 > input');

    if (!outer || !inner || !input) {
      throw new Error('Element not available');
    }
    return { calls: [] as string[], outer, inner, input };
  };

  it('should call the handlers of an inner delegate before those of an outer one', () => {
    const { calls, inner, input } = setup();

    delegate(document).on('click', 'input', () => calls.push('document'));
    delegate(inner).on('click', 'input', () => calls.push('inner'));
    input.click();

    expect(calls).toEqual(['inner', 'document']);
  });

  it('should keep an event stopped by an inner delegate from outer delegates and native listeners', () => {
    const { calls, outer, inner, input } = setup();

    outer.addEventListener('click', () => calls.push('native'));
    delegate(document).on('click', 'input', () => calls.push('document'));
    delegate(inner)
      .on('click', 'input', evt => {
        calls.push('inner');
        evt.stopPropagation();
      })
      .on('click', 'input', () => calls.push('inner, same element'));
    input.click();

    expect(calls).toEqual(['inner', 'inner, same element']);
  });

  it('should stop only the passive handlers registered later with stopImmediatePropagation', () => {
    const { calls, outer, input } = setup();

    delegate(document)
      .on('click', 'input', evt => {
        calls.push('click');
        evt.stopImmediatePropagation();
      })
      .on('click:passive', 'input', () => calls.push('later passive'));
    delegate(outer)
      .on('mousedown:passive', 'input', () => calls.push('earlier passive'))
      .on('mousedown', 'input', evt => {
        calls.push('mousedown');
        evt.stopImmediatePropagation();
      });
    input.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    input.click();

    expect(calls).toEqual(['earlier passive', 'mousedown', 'click']);
  });

  it('should call the passive handlers of the same base after stopPropagation', () => {
    const { calls, input } = setup();

    delegate(document)
      .on('click', 'input', evt => {
        calls.push('click');
        evt.stopPropagation();
      })
      .on('click', '.div1', () => calls.push('click, ancestor'))
      .on('click:passive', '.div1', () => calls.push('passive, ancestor'));
    input.click();

    expect(calls).toEqual(['click', 'passive, ancestor']);
  });

  it('should not keep a non-bubbling event from its target when an outer delegate stops it', () => {
    const { calls, inner, input } = setup();

    input.addEventListener('focus', () => calls.push('native'));
    delegate(document).on('focus', 'input', evt => {
      calls.push('document');
      evt.stopImmediatePropagation();
    });
    delegate(inner).on('focus', 'input', () => calls.push('inner'));
    input.dispatchEvent(new FocusEvent('focus'));

    expect(calls).toEqual(['document', 'inner', 'native']);
  });

  it('should match a >> chain along the original path after an inner delegate moves the element', () => {
    const { calls, inner, input } = setup();
    const aside = document.createElement('aside');

    document.body.append(aside);
    delegate(inner).on('click', 'input', () => aside.append(input));
    delegate(document)
      .on('click', 'aside >> input', () => calls.push('aside'))
      .on('click', '.div1 >> input', () => calls.push('div1'));
    input.click();

    expect(calls).toEqual(['div1']);
  });

  it('should call the outer delegates after an inner one removes the source element of a pierced event', () => {
    const { calls } = setup();
    const box1 = document.querySelector<HTMLElement>('.box1');
    const check1 = box1?.shadowRoot?.querySelector<HTMLInputElement>('.check1');

    if (!box1 || !check1) {
      throw new Error('Element not available');
    }

    check1.addEventListener('change', evt => {
      pierce(box1, evt);
    });
    delegate(box1).on('change', '.check1', () => {
      calls.push('box1');
      check1.remove();
    });
    delegate(document)
      .on('change', '.div1', () => calls.push('div1'))
      .on('change', '.box1 >> .check1', () => calls.push('box1 >> check1'))
      .on('change', () => calls.push('document'));
    check1.click();

    expect(calls).toEqual(['box1', 'box1 >> check1', 'div1', 'document']);
  });

  it('should stop the event sent by pierce rather than its source event', () => {
    const { calls, inner } = setup();
    const box1 = document.querySelector<HTMLElement>('.box1');
    const root = box1?.shadowRoot;

    if (!box1 || !root) {
      throw new Error('Element not available');
    }

    root.addEventListener('change', () => calls.push('source'));
    delegate(root).on('change', '.check1', evt => {
      pierce(box1, evt);
    });
    delegate(inner).on('change', '.check1', evt => {
      calls.push('inner');
      evt.stopPropagation();
    });
    delegate(document).on('change', '.check1', () => calls.push('document'));
    root.querySelector<HTMLInputElement>('.check1')?.click();

    expect(calls).toEqual(['source', 'inner']);
  });
});
