import { vi } from "vitest";

type Listener = (event: Event) => void;

export class TestEventTarget {
  private readonly listeners = new Map<string, Set<Listener>>();

  addEventListener(type: string, listener: Listener, _options?: AddEventListenerOptions): void {
    const listeners = this.listeners.get(type) ?? new Set<Listener>();
    listeners.add(listener);
    this.listeners.set(type, listeners);
  }

  removeEventListener(type: string, listener: Listener, _options?: AddEventListenerOptions): void {
    this.listeners.get(type)?.delete(listener);
  }

  dispatch(type: string, event: Event): boolean {
    const target = this as unknown as TestEventTarget;
    if (!event.target) Object.defineProperty(event, "target", { configurable: true, value: target });
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener.call(this, event);
    return !event.defaultPrevented;
  }
}

export class TestElement extends TestEventTarget {
  readonly tagName: string;
  readonly children: TestElement[] = [];
  readonly dataset: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  readonly style: Record<string, string> = {};
  parentElement: TestElement | null = null;
  className = "";
  hidden = false;
  tabIndex = -1;
  href = "";
  target = "";
  rel = "";
  type = "";
  min = "";
  step = "";
  max = "";
  private currentValue = "";
  private text: string | null = null;

  constructor(tagName: string) {
    super();
    this.tagName = tagName.toLowerCase();
  }

  get value(): string {
    return this.currentValue;
  }

  set value(next: string) {
    const numeric = Number(next);
    this.currentValue = this.isRange && this.max !== "" && numeric > Number(this.max)
      ? this.max
      : String(next);
  }

  private get isRange(): boolean {
    return this.tagName === "input" && this.type === "range";
  }

  get textContent(): string {
    return this.text ?? this.children.map((child) => child.textContent).join("");
  }

  set textContent(next: string) {
    this.replaceChildren();
    this.text = next;
  }

  get childNodes(): TestElement[] {
    return this.children;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
    if (name.startsWith("data-")) {
      this.dataset[name.slice(5).replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())] = value;
    }
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  append(...nodes: Array<TestElement | string>): void {
    for (const node of nodes) {
      if (typeof node === "string") {
        this.text = (this.text ?? "") + node;
      } else {
        node.parentElement = this;
        this.children.push(node);
      }
    }
  }

  replaceChildren(...nodes: Array<TestElement | string>): void {
    for (const child of this.children) child.parentElement = null;
    this.children.splice(0);
    this.text = null;
    this.append(...nodes);
  }

  remove(): void {
    const siblings = this.parentElement?.children;
    const index = siblings?.indexOf(this) ?? -1;
    if (index >= 0) siblings?.splice(index, 1);
    this.parentElement = null;
  }

  matches(selector: string): boolean {
    if (selector.startsWith('[contenteditable]')) {
      const value = this.getAttribute("contenteditable");
      return value !== null && value !== "false";
    }
    const match = /^([a-z0-9-]+)?(?:\[([^=\]]+)(?:="([^"]*)")?\])?$/.exec(selector);
    if (!match) return false;
    const [, tag, attribute, expected] = match;
    if (tag && this.tagName !== tag) return false;
    if (attribute) {
      const actual = attribute.startsWith("data-")
        ? this.dataset[attribute.slice(5).replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase())]
        : attribute === "type" ? this.type : this.getAttribute(attribute);
      if (actual === undefined || actual === null) return false;
      if (expected !== undefined && actual !== expected) return false;
    }
    return true;
  }

  closest(selector: string): TestElement | null {
    for (let current: TestElement | null = this; current; current = current.parentElement) {
      if (selector.split(",").some((part) => current?.matches(part.trim()))) return current;
    }
    return null;
  }

  querySelector(selector: string): TestElement | null {
    for (const child of this.children) {
      if (child.matches(selector)) return child;
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }

  querySelectorAll(selector: string): TestElement[] {
    const matches: TestElement[] = [];
    for (const child of this.children) {
      if (child.matches(selector)) matches.push(child);
      matches.push(...child.querySelectorAll(selector));
    }
    return matches;
  }

  focus(): void {
    (document as unknown as TestDocument).activeElement = this;
  }

  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return { left: 0, top: 0, width: 800, height: 600 };
  }

  setPointerCapture(): void {}
  hasPointerCapture(): boolean { return false; }
  releasePointerCapture(): void {}
}

interface TestDocument {
  activeElement: TestElement | null;
  createElement(tagName: string): TestElement;
}

export function installTestDom(): TestEventTarget {
  const testDocument: TestDocument = {
    activeElement: null,
    createElement: (tagName) => new TestElement(tagName),
  };
  const testWindow = new TestEventTarget();
  vi.stubGlobal("document", testDocument);
  vi.stubGlobal("Element", TestElement);
  vi.stubGlobal("window", testWindow);
  return testWindow;
}

export function keyEvent(target: TestElement, key: string, code = key): KeyboardEvent {
  const event = {
    target,
    key,
    code,
    defaultPrevented: false,
    preventDefault() { event.defaultPrevented = true; },
  };
  return event as unknown as KeyboardEvent;
}
