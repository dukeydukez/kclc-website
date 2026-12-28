// A stand-in Supabase client for unit tests that records every call made on it:
// each query-builder method (whatever its name), each RPC with its arguments,
// and each storage call. Reads resolve from canned results, so two runs with the
// same results return the same data and differ only in what the code asked for.

export type RecordedResult = { data: unknown; error: unknown; count?: number | null };
export type RecordedCall = { target: string; op: string; args: unknown[] };

/** A canned result, or one chosen from the builder methods called on that chain. */
export type CannedResult = RecordedResult | ((ops: readonly string[]) => RecordedResult);

export type RecordingOptions = {
  /** Who auth.getUser() says is signed in (null: signed out). */
  authUid: string | null;
  tables?: Record<string, CannedResult>;
  rpcs?: Record<string, CannedResult>;
};

const EMPTY_ROWS: RecordedResult = { data: [], error: null };
const NO_VALUE: RecordedResult = { data: null, error: null };

function resolveCanned(canned: CannedResult | undefined, ops: readonly string[], fallback: RecordedResult): RecordedResult {
  if (canned === undefined) return fallback;
  return typeof canned === "function" ? canned(ops) : canned;
}

export function recordingClient({ authUid, tables = {}, rpcs = {} }: RecordingOptions) {
  const calls: RecordedCall[] = [];

  function chain(target: string, result: (ops: readonly string[]) => RecordedResult): unknown {
    const ops: string[] = [];
    const proxy: unknown = new Proxy(
      {},
      {
        get: (_t, op) => {
          if (op === "then") {
            return (onOk?: (r: RecordedResult) => unknown, onErr?: (e: unknown) => unknown) =>
              Promise.resolve(result(ops)).then(onOk, onErr);
          }
          return (...args: unknown[]) => {
            ops.push(String(op));
            calls.push({ target, op: String(op), args });
            return proxy;
          };
        },
      },
    );
    return proxy;
  }

  const from = (table: string) => {
    calls.push({ target: table, op: "from", args: [table] });
    return chain(table, (ops) => resolveCanned(tables[table], ops, EMPTY_ROWS));
  };
  const rpc = (fn: string, args?: unknown) => {
    calls.push({ target: `rpc:${fn}`, op: "rpc", args: args === undefined ? [fn] : [fn, args] });
    return chain(`rpc:${fn}`, (ops) => resolveCanned(rpcs[fn], ops, NO_VALUE));
  };

  const client = {
    auth: {
      getUser: async () => ({ data: { user: authUid ? { id: authUid } : null }, error: null }),
      getClaims: async () => ({ data: authUid ? { claims: { sub: authUid } } : null, error: null }),
      mfa: { listFactors: async () => ({ data: { all: [], totp: [] }, error: null }) },
    },
    from,
    rpc,
    schema: (_name: string) => ({ from, rpc }),
    storage: {
      from: (bucket: string) => {
        calls.push({ target: `storage:${bucket}`, op: "from", args: [bucket] });
        return chain(`storage:${bucket}`, () => EMPTY_ROWS);
      },
    },
  };

  return { client, calls };
}

/** True when `value` appears anywhere inside a recorded argument (strings searched as substrings). */
export function argumentsContain(calls: readonly RecordedCall[], value: string): boolean {
  const seen = (v: unknown): boolean => {
    if (typeof v === "string") return v.includes(value);
    if (Array.isArray(v)) return v.some(seen);
    if (v && typeof v === "object") return Object.values(v).some(seen);
    return false;
  };
  return calls.some((c) => seen(c.args));
}
