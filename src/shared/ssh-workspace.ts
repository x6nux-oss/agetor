export const SSH_WORKSPACE_LIMIT = 1024 * 1024;

export type SshWorkspaceAction =
  | { action: "connect" }
  | { action: "open"; project: string }
  | { action: "create"; project: string; title: string; prompt: string; agent: string }
  | { action: "detail" | "start" | "cancel" | "diff"; project: string; task: string }
  | { action: "send"; project: string; task: string; message: string }
  | { action: "answer"; project: string; task: string; interaction: string; picks: number[][] };

export interface SshWorkspaceTarget { host: string; binary?: string }
export interface SshProject { name: string; path: string }
export interface SshAgent { id: string; label: string }
export interface SshTask { id: string; title: string; agent: string; column: string; pending: number }
export interface SshQuestion { prompt: string; options: string[]; multi: boolean }
export interface SshInteraction { id: string; detail?: string; questions: SshQuestion[] }
export interface SshTaskDetail { task: SshTask; log: string; more: boolean; interactions: SshInteraction[] }

function stringField(value: unknown, label: string, max: number): string {
  if (typeof value !== "string" || value.length > max || !value.trim() || value.includes("\0")) {
    throw new Error(`Invalid SSH workspace ${label}`);
  }
  return value;
}

export function readSshWorkspaceAction(input: unknown): SshWorkspaceAction {
  if (!input || typeof input !== "object") throw new Error("Invalid SSH workspace request");
  const v = input as Record<string, unknown>;
  if (v.action === "connect") return { action: "connect" };
  if (!["open", "create", "detail", "start", "cancel", "diff", "send", "answer"].some((x) => x === v.action)) {
    throw new Error("Unknown SSH workspace action");
  }
  const project = stringField(v.project, "project", 4096);
  if (!project.startsWith("/")) throw new Error("Remote project must be an absolute POSIX path");
  switch (v.action) {
    case "open": return { action: "open", project };
    case "create": return { action: "create", project, title: stringField(v.title, "title", 500),
      prompt: stringField(v.prompt, "prompt", 32000), agent: stringField(v.agent, "agent", 128) };
    default: {
      const task = stringField(v.task, "task ID", 64);
      if (!/^[a-zA-Z0-9_-]+$/.test(task)) throw new Error("Invalid SSH workspace task ID");
      if (v.action === "answer") {
        const interaction = stringField(v.interaction, "interaction ID", 128);
        const picks = v.picks;
        if (!Array.isArray(picks) || picks.length < 1 || picks.length > 12
          || !picks.every((row: unknown) => Array.isArray(row) && row.length > 0 && row.length <= 32
            && row.every((n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n < 100))) {
          throw new Error("Invalid SSH workspace answer");
        }
        return { action: "answer", project, task, interaction, picks: picks as number[][] };
      }
      if (v.action === "send") return { action: "send", project, task, message: stringField(v.message, "message", 32000) };
      return { action: v.action as "detail" | "start" | "cancel" | "diff", project, task };
    }
  }
}

export async function readSshWorkspaceJson(stream: ReadableStream<Uint8Array> | null, max: number): Promise<unknown> {
  return JSON.parse(await readSshWorkspaceText(stream, max)) as unknown;
}

export async function readSshWorkspaceText(stream: ReadableStream<Uint8Array> | null, max: number): Promise<string> {
  if (!stream) throw new Error("Missing SSH workspace stream");
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > max) { void reader.cancel().catch(() => {}); throw new Error("SSH workspace response is too large"); }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}
