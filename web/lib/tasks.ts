// The one task list. Kept on the server so every browser shows the same plan.
import { db } from "./db";
import { HttpError } from "./http";
import { isUuid } from "./core-ids";
import { needsLatestSchema } from "./latest-schema";

/** `at` is when it starts (ISO), `due` the day it has to be finished (YYYY-MM-DD). */
export interface Task { id: string; task: string; minutes: number; done: boolean; at?: string; due?: string; doneAt?: string; moves?: number }
interface TaskRow { id: string; user_id: string; task: string; minutes: number; at: string | null; due: string | null; done_at: string | null; moves: number; created_at: string }

export const MAX_TASKS = 500;
const KEEP_DONE_MS = 60 * 86400_000;

/** A task from the browser, checked and tidied. Throws a 400 on anything unusable. */
export function cleanTask(v: unknown): Task {
  const t = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const task = typeof t.task === "string" ? t.task.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim() : "";
  const minutes = Number(t.minutes);
  if (!isUuid(t.id)) throw new HttpError(400, "invalid_task", "That task has no id.");
  if (!task || task.length > 200) throw new HttpError(400, "invalid_task", "A task needs a name of up to 200 characters.");
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 90) throw new HttpError(400, "invalid_task", "A task takes 1 to 90 minutes.");
  const time = (x: unknown, name: string) => {
    if (x === undefined || x === null || x === "") return undefined;
    const ms = typeof x === "string" ? Date.parse(x) : NaN;
    if (!Number.isFinite(ms)) throw new HttpError(400, "invalid_task", `That ${name} isn’t a date.`);
    return new Date(ms).toISOString();
  };
  const due = t.due === undefined || t.due === null || t.due === "" ? undefined : String(t.due);
  if (due && (!/^\d{4}-\d\d-\d\d$/.test(due) || !Number.isFinite(Date.parse(due)))) throw new HttpError(400, "invalid_task", "That deadline isn’t a date.");
  const done = t.done === true;
  return {
    id: t.id, task, minutes, done, at: time(t.at, "start time"), due,
    doneAt: done ? time(t.doneAt, "finish time") ?? new Date().toISOString() : undefined,
    moves: Math.max(0, Math.min(1000, Math.round(Number(t.moves) || 0))),
  };
}

const fromRow = (r: TaskRow): Task => ({
  id: r.id, task: r.task, minutes: r.minutes, done: !!r.done_at, moves: r.moves,
  ...(r.at && { at: new Date(r.at).toISOString() }), ...(r.due && { due: r.due }), ...(r.done_at && { doneAt: new Date(r.done_at).toISOString() }),
});
const toRow = (t: Task) => ({ task: t.task, minutes: t.minutes, at: t.at ?? null, due: t.due ?? null, done_at: t.doneAt ?? null, moves: t.moves ?? 0 });

/** Everything still to do, plus what was finished in the last two months, oldest first. */
export async function listTasks(userId: string): Promise<Task[]> {
  const rows = await needsLatestSchema(() => db().find<TaskRow>("bodi_tasks", { user_id: userId }));
  const since = Date.now() - KEEP_DONE_MS;
  return rows.filter((r) => !r.done_at || Date.parse(r.done_at) > since)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id.localeCompare(b.id)).map(fromRow);
}

export async function saveTasks(userId: string, save: Task[], remove: string[]) {
  await needsLatestSchema(async () => {
    if (remove.length) await db().remove("bodi_tasks", { user_id: userId, id: remove });
    if (!save.length) return;
    const have = new Set((await db().find<TaskRow>("bodi_tasks", { user_id: userId })).map((r) => r.id));
    if (have.size + save.filter((t) => !have.has(t.id)).length > MAX_TASKS) throw new HttpError(409, "too_many_tasks", `${MAX_TASKS} tasks is the most Bodi keeps. Clear some finished ones first.`);
    // New tasks go in one after another so they keep the order they were added in.
    const now = Date.now();
    for (const [i, t] of save.entries()) {
      if (have.has(t.id)) await db().change("bodi_tasks", { id: t.id, user_id: userId }, toRow(t));
      else await db().add("bodi_tasks", { id: t.id, user_id: userId, created_at: new Date(now + i).toISOString(), ...toRow(t) });
    }
  });
}
