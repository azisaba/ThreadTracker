import { AsyncLocalStorage } from "node:async_hooks";

type Value = string | number | null;
type Query = { sql: string; params: Value[] };
type Result = {
  results: Record<string, unknown>[];
  meta: { changes: number };
};

type Statement = {
  bind(...params: Value[]): Statement;
};
export type D1Binding = {
  prepare(sql: string): Statement;
  batch(statements: Statement[]): Promise<Result[]>;
};

let getBinding: (() => Promise<D1Binding | undefined>) | undefined;
export function configureD1(provider: () => Promise<D1Binding | undefined>) {
  getBinding = provider;
}

async function execute(queries: Query[]): Promise<Result[]> {
  const binding = await getBinding?.();
  if (!binding) throw new Error("The ThreadTracker D1 binding is missing");
  return binding.batch(
    queries.map(({ sql, params }) => binding.prepare(sql).bind(...params)),
  );
}

const writes = new AsyncLocalStorage<Query[]>();
const bumpRevision: Query = {
  sql: "UPDATE write_revision SET revision=revision+1 WHERE id=1",
  params: [],
};

export function db() {
  return {
    prepare(sql: string) {
      return {
        async all(...params: Value[]) {
          const [result] = await execute([{ sql, params }]);
          return result.results;
        },
        async get(...params: Value[]) {
          const [result] = await execute([{ sql, params }]);
          return result.results[0];
        },
        async run(...params: Value[]) {
          const [result] = await execute([{ sql, params }, bumpRevision]);
          return result.meta;
        },
        queue(...params: Value[]) {
          const batch = writes.getStore();
          if (!batch)
            throw new Error("A transaction is required to queue writes");
          batch.push({ sql, params });
        },
      };
    },
  };
}

// D1 batches commit atomically. Check that the database has not changed since
// the reads that informed this batch, then retry the whole operation on conflict.
export async function transaction<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const revision = await db()
      .prepare("SELECT revision FROM write_revision WHERE id=1")
      .get();
    if (!revision) throw new Error("Run the ThreadTracker D1 migrations first");
    const batch: Query[] = [];
    const result = await writes.run(batch, operation);
    if (!batch.length) return result;
    try {
      await execute([
        {
          sql: "UPDATE write_revision SET revision=CASE WHEN revision=? THEN revision+1 ELSE -1 END WHERE id=1",
          params: [Number(revision.revision)],
        },
        ...batch,
      ]);
      return result;
    } catch (error) {
      if (
        !(error instanceof Error && error.message.includes("write_conflict")) ||
        attempt === 4
      )
        throw error;
    }
  }
  throw new Error("D1 write conflict");
}
