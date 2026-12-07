// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The fake widget's latest props, so tests can fire Cloudflare's callbacks. */
type WidgetProps = Record<string, (...args: unknown[]) => void> & { siteKey: string };
const widgets: WidgetProps[] = [];
vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: (props: WidgetProps) => {
    widgets.push(props);
    return <div data-testid="turnstile" />;
  },
}));

vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "site-key");
const { UploadPassProvider, UploadCheck, useUploadPass, CHECK_TIMEOUT_MS, LOAD_FAILED, CHECK_INTERRUPTED } =
  await import("./UploadPass");

const PASS = `${Date.now() + 30 * 60 * 1000}.${"a".repeat(64)}`;
const latest = () => widgets[widgets.length - 1];
const fetchMock = vi.fn();

type GetPass = (fieldId: string) => Promise<string | null>;
let getPass: GetPass = () => Promise.reject(new Error("not mounted"));

function Field({ id }: { id: string }) {
  getPass = useUploadPass().getPass;
  return <UploadCheck fieldId={id} />;
}

let showDesign: (show: boolean) => void = () => {};
function Form() {
  const [design, setDesign] = useState(true);
  showDesign = setDesign;
  return (
    <UploadPassProvider>
      {design && <Field id="designFiles" />}
      <Field id="audioFile" />
    </UploadPassProvider>
  );
}

/** Starts getPass and records how it settles, without letting a rejection go unhandled. */
function track(promise: Promise<string | null>) {
  const state: { value?: string | null; error?: string; done: boolean } = { done: false };
  promise.then(
    (value) => Object.assign(state, { value, done: true }),
    (error: Error) => Object.assign(state, { error: error.message, done: true }),
  );
  return state;
}

const flush = () => act(async () => {});

beforeEach(() => {
  widgets.length = 0;
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  render(<Form />);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("UploadPassProvider", () => {
  it("runs one check for several files and gives each the same pass", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ required: true, pass: PASS })));
    let a!: ReturnType<typeof track>;
    let b!: ReturnType<typeof track>;
    await act(async () => {
      a = track(getPass("designFiles"));
      b = track(getPass("audioFile"));
    });
    const mounted = widgets.length;
    await act(async () => latest().onSuccess("token"));
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toEqual({ value: PASS, done: true });
    expect(b).toEqual({ value: PASS, done: true });
    expect(mounted).toBeGreaterThan(0);
  });

  it("reuses a fresh pass without another check", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ required: true, pass: PASS })));
    await act(async () => void track(getPass("designFiles")));
    await act(async () => latest().onSuccess("token"));
    await flush();
    const rendered = widgets.length;
    let again!: ReturnType<typeof track>;
    await act(async () => {
      again = track(getPass("audioFile"));
    });
    expect(again).toEqual({ value: PASS, done: true });
    expect(widgets.length).toBe(rendered);
  });

  it("fails every waiting upload when the widget errors, then allows a new check", async () => {
    let first!: ReturnType<typeof track>;
    await act(async () => {
      first = track(getPass("designFiles"));
    });
    await act(async () => latest().onError());
    expect(first).toEqual({ error: LOAD_FAILED, done: true });

    const before = widgets.length;
    await act(async () => void track(getPass("designFiles")));
    expect(widgets.length).toBeGreaterThan(before);
  });

  it("fails with a way out if Cloudflare's script never loads", async () => {
    vi.useFakeTimers();
    let waiting!: ReturnType<typeof track>;
    await act(async () => {
      waiting = track(getPass("designFiles"));
    });
    await act(async () => vi.advanceTimersByTime(CHECK_TIMEOUT_MS + 1));
    expect(waiting).toEqual({ error: LOAD_FAILED, done: true });
  });

  it("fails when the script itself can't load", async () => {
    let waiting!: ReturnType<typeof track>;
    await act(async () => {
      waiting = track(getPass("designFiles"));
    });
    await act(async () => (latest() as unknown as { scriptOptions: { onError: () => void } }).scriptOptions.onError());
    expect(waiting).toEqual({ error: LOAD_FAILED, done: true });
  });

  it("doesn't time out a person who is looking at the checkbox", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ required: true, pass: PASS })));
    let waiting!: ReturnType<typeof track>;
    await act(async () => {
      waiting = track(getPass("designFiles"));
    });
    await act(async () => latest().onBeforeInteractive());
    await act(async () => vi.advanceTimersByTime(CHECK_TIMEOUT_MS * 3));
    expect(waiting.done).toBe(false);
    await act(async () => latest().onSuccess("token"));
    await flush();
    expect(waiting).toEqual({ value: PASS, done: true });
  });

  it("restarts the clock once the box is ticked, so a stalled finish still ends", async () => {
    vi.useFakeTimers();
    let waiting!: ReturnType<typeof track>;
    await act(async () => {
      waiting = track(getPass("designFiles"));
    });
    await act(async () => latest().onBeforeInteractive());
    await act(async () => latest().onAfterInteractive());
    await act(async () => vi.advanceTimersByTime(CHECK_TIMEOUT_MS + 1));
    expect(waiting).toEqual({ error: LOAD_FAILED, done: true });
  });

  it("ends the check if its field disappears, so other uploads can retry", async () => {
    let design!: ReturnType<typeof track>;
    let audio!: ReturnType<typeof track>;
    await act(async () => {
      design = track(getPass("designFiles"));
      audio = track(getPass("audioFile"));
    });
    await act(async () => showDesign(false));
    expect(design).toEqual({ error: CHECK_INTERRUPTED, done: true });
    expect(audio).toEqual({ error: CHECK_INTERRUPTED, done: true });

    const before = widgets.length;
    await act(async () => void track(getPass("audioFile")));
    expect(widgets.length).toBeGreaterThan(before);
  });

  it("needs no pass when the server says Turnstile isn't configured", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ required: false })));
    let first!: ReturnType<typeof track>;
    await act(async () => {
      first = track(getPass("designFiles"));
    });
    await act(async () => latest().onSuccess("token"));
    await flush();
    expect(first).toEqual({ value: null, done: true });
  });
});
