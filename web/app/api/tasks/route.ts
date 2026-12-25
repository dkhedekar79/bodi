import { requireUser } from "@/lib/accounts";
import { isUuid } from "@/lib/core-ids";
import { HttpError, json, rateLimit, readJson, route } from "@/lib/http";
import { cleanTask, listTasks, saveTasks } from "@/lib/tasks";

export const GET = route(async (req) => {
  const user = await requireUser(req);
  return json({ tasks: await listTasks(user.id) });
});

// Saves changed tasks and removes deleted ones in one go, then returns the whole list.
export const POST = route(async (req) => {
  const user = await requireUser(req);
  rateLimit(req, `tasks:${user.id}`, 120, 60_000);
  const body = await readJson(req, 200_000);
  const save = Array.isArray(body.save) ? body.save : [], remove = Array.isArray(body.remove) ? body.remove : [];
  if (save.length > 200 || remove.length > 200) throw new HttpError(400, "too_many_changes", "That’s too many changes at once.");
  if (!remove.every(isUuid)) throw new HttpError(400, "invalid_task");
  await saveTasks(user.id, save.map(cleanTask), remove);
  return json({ tasks: await listTasks(user.id) });
});
