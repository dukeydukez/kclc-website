// Tests only: a stand-in for BroadcastChannel. Every instance with the same name
// hears every other instance's messages, never its own, like the real thing.

type Listener = (event: MessageEvent) => void;

export class FakeChannel {
  static instances: FakeChannel[] = [];
  static posted: { name: string; data: unknown }[] = [];

  readonly name: string;
  private listeners: Listener[] = [];
  closed = false;

  constructor(name: string) {
    this.name = name;
    FakeChannel.instances.push(this);
  }

  postMessage(data: unknown): void {
    FakeChannel.posted.push({ name: this.name, data });
    for (const other of FakeChannel.instances) {
      if (other !== this && other.name === this.name && !other.closed) other.emit(data);
    }
  }

  addEventListener(_type: "message", listener: Listener): void {
    this.listeners.push(listener);
  }

  removeEventListener(_type: "message", listener: Listener): void {
    this.listeners = this.listeners.filter((l) => l !== listener);
  }

  close(): void {
    this.closed = true;
  }

  emit(data: unknown): void {
    for (const l of this.listeners) l(new MessageEvent("message", { data }));
  }

  /** A message from another tab: a fresh instance posts it. */
  static fromAnotherTab(name: string, data: unknown): void {
    new FakeChannel(name).postMessage(data);
  }

  /**
   * Forgets what was posted. Instances stay: broadcast.ts keeps one channel per
   * tab for the life of the module, and it must still hear the next test's messages.
   */
  static reset(): void {
    FakeChannel.instances = FakeChannel.instances.filter((c) => !c.closed);
    FakeChannel.posted = [];
  }
}

const original = Object.getOwnPropertyDescriptor(globalThis, "BroadcastChannel");

export function restoreBroadcastChannel(): void {
  FakeChannel.reset();
  if (original) Object.defineProperty(globalThis, "BroadcastChannel", original);
  else Reflect.deleteProperty(globalThis, "BroadcastChannel");
}

export function stubBroadcastChannel(): void {
  FakeChannel.reset();
  Object.defineProperty(globalThis, "BroadcastChannel", { value: FakeChannel, configurable: true, writable: true });
}
