import { getCloudflareContext } from "@opennextjs/cloudflare";
import { configureD1, type D1Binding } from "@threadtracker/db";

export async function workerDatabase() {
  const { env } = await getCloudflareContext({ async: true });
  return (env as { DB?: D1Binding }).DB;
}

configureD1(workerDatabase);
