import "server-only";
import type { AgentStep, AgentTurn } from "./agent-tools";
import { toAction } from "./agent-tools";
import { connectorNames } from "./connector-types";
import { parseConnectorText, runConnectorText } from "./connector-text";
import { parseDriveText, runDriveText } from "./drive-text";

const open = (url: string) => toAction("action_0", "open_url", { url });

/**
 * Handles "Find/Open/Read from Drive: …" and "Find/Open from Classroom, Meet or Slack: …".
 * Null for every other request, which then goes to the agent.
 */
export async function connectorTurn(goal: string, steps: AgentStep[], userId: string | null | undefined): Promise<AgentTurn | null> {
  const drive = parseDriveText(goal);
  const service = drive ? null : parseConnectorText(goal);
  if (!drive && !service) return null;
  const name = service ? connectorNames[service.provider] : "Google Drive";
  if (steps.length) {
    const failed = steps.find(step => (step.result as { ok?: unknown } | undefined)?.ok !== true);
    return { done: true, reply: failed ? `I found it in ${name}, but Chrome couldn’t finish opening it.`
      : steps.length > 1 ? `Opened it from ${name} and started your timer.` : `Opened it from ${name}.` };
  }
  if (service) {
    const result = await runConnectorText(service, userId);
    return result.reply !== undefined ? { done: true, reply: result.reply } : { done: false, actions: [open(result.url)] };
  }
  const result = await runDriveText(drive!, userId);
  if ("reply" in result) return { done: true, reply: result.reply };
  return { done: false, actions: [open(result.file.url),
    ...(result.duration ? [toAction("action_1", "start_focus", { task: result.task, duration: result.duration })] : [])] };
}
