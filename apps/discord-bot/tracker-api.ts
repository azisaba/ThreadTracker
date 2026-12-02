import type * as core from "@threadtracker/core";

const base = process.env.APP_URL;
const token = process.env.BOT_API_TOKEN;
if (!base || !token || token.length < 32)
  throw new Error(
    "APP_URL and a BOT_API_TOKEN of at least 32 characters are required",
  );
const endpoint = new URL("/api/bot", base);

function remote<K extends keyof typeof core>(operation: K) {
  return async (
    ...args: Parameters<
      Extract<(typeof core)[K], (...args: never[]) => unknown>
    >
  ): Promise<
    Awaited<
      ReturnType<Extract<(typeof core)[K], (...args: never[]) => unknown>>
    >
  > => {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ operation, args }),
      signal: AbortSignal.timeout(15_000),
      redirect: "error",
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok)
      throw new Error(
        payload?.error ?? `Tracker API failed (${response.status})`,
      );
    return payload.result ?? undefined;
  };
}

export const activeNotification = remote("activeNotification");
export const completeNotification = remote("completeNotification");
export const configuration = remote("configuration");
export const projects = remote("projects");
export const filteredTicketList = remote("filteredTicketList");
export const createForumTicket = remote("createForumTicket");
export const createLinkedTicket = remote("createLinkedTicket");
export const newTicketProjects = remote("newTicketProjects");
export const createTicket = remote("createTicket");
export const newTicketProject = remote("newTicketProject");
export const destination = remote("destination");
export const getTicket = remote("getTicket");
export const ingestMessage = remote("ingestMessage");
export const linkTicket = remote("linkTicket");
export const pending = remote("pending");
export const publicSummary = remote("publicSummary");
export const retryNotification = remote("retryNotification");
export const setTicket = remote("setTicket");
export const ticketAt = remote("ticketAt");
export const tickets = remote("tickets");
export const unlinkTicket = remote("unlinkTicket");
export const forumTagPlan = remote("forumTagPlan");
export const forumTagSyncError = remote("forumTagSyncError");
export const ingestForumTags = remote("ingestForumTags");
