/**
 * An in-memory BroadcastChannel for jsdom tests: each instance stands in for one browser
 * tab, and postMessage delivers to every other open instance with the same name, synchronously.
 */
export class FakeBroadcastChannel {
  static open = new Set<FakeBroadcastChannel>();
  private listeners = new Set<(e: MessageEvent) => void>();

  constructor(public name: string) {
    FakeBroadcastChannel.open.add(this);
  }

  postMessage(data: unknown): void {
    for (const other of FakeBroadcastChannel.open) {
      if (other === this || other.name !== this.name) continue;
      for (const l of other.listeners) l(new MessageEvent("message", { data }));
    }
  }

  addEventListener(_type: "message", l: (e: MessageEvent) => void): void {
    this.listeners.add(l);
  }

  removeEventListener(_type: "message", l: (e: MessageEvent) => void): void {
    this.listeners.delete(l);
  }

  close(): void {
    FakeBroadcastChannel.open.delete(this);
  }
}
