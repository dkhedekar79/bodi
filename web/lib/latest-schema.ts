import { schemaBehind } from "./db";
import { HttpError } from "./http";

/** Runs database work for a feature whose tables may not exist yet, and says so plainly when they don't. */
export async function needsLatestSchema<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); }
  catch (e) {
    if (schemaBehind(e)) throw new HttpError(503, "database_update_needed", "This isn’t switched on yet.");
    throw e;
  }
}
