import { realpath } from "node:fs/promises";
import { readSshWorkspaceAction, readSshWorkspaceJson, type SshInteraction, type SshTask, type SshWorkspaceAction } from "../../shared/ssh-workspace.ts";
import type { AnyRequest } from "../../bun/interactions.ts";
import type { Task } from "../../shared/types.ts";
import { AgetorClient } from "../api-client.ts";
import { getClient } from "../context.ts";
import { resumableRunId, runControl } from "../run-logic.ts";

const MAX_LOG = 96_000;
const summarize = (task: Task): SshTask => ({
  id: task.id, title: task.title, agent: task.agent, column: task.column, pending: task.pendingInteractionCount,
});

function summarizeInteraction(request: AnyRequest): SshInteraction | null {
  if (request.kind === "ask_questions" && request.questions.length <= 12 &&
      request.questions.every((q) => q.options.length > 0)) {
    return { id: request.id, questions: request.questions.map((q) => ({
      prompt: q.question, options: q.options.map((o) => o.label), multi: !!q.multiSelect,
    })) };
  }
  if (request.kind === "fx_permission") {
    return { id: request.id,
      detail: request.toolCall.rawInput === undefined ? undefined : JSON.stringify(request.toolCall.rawInput).slice(0, 4000),
      questions: [{ prompt: request.toolCall.title ?? request.toolCall.kind ?? "", options: request.options.map((o) => o.name), multi: false }],
    };
  }
  if (request.kind === "tmux_prompt" && request.choices.length > 0 && !request.answerKind) {
    return { id: request.id, detail: request.paneText.slice(-4000),
      questions: [{ prompt: "", options: request.choices.map((o) => o.label), multi: false }],
    };
  }
  return null;
}

async function answerInteraction(client: AgetorClient, task: Task, id: string, picks: number[][]) {
  const request = (await client.pendingInteractions(task.id)).find((req) => req.id === id && req.taskId === task.id);
  const card = request ? summarizeInteraction(request) : null;
  if (!request || !card || picks.length !== card.questions.length ||
      !card.questions.every((q, i) => (q.multi || picks[i]!.length === 1)
        && new Set(picks[i]).size === picks[i]!.length && picks[i]!.every((n) => n < q.options.length))) {
    throw new Error("Remote interaction changed or the answer is invalid");
  }
  if (request.kind === "ask_questions") {
    const result = await client.answerAskQuestions(id, request.questions.map((q, i) => {
      const options = picks[i]!.map((n) => q.options[n]!);
      const ids = options.flatMap((o) => o.id ? [o.id] : []);
      return { selected: options.map((o) => o.label), ...(ids.length === options.length ? { selectedOptionIds: ids } : {}) };
    }));
    if (!result.ok) throw new Error("Remote agent did not accept the answer");
  } else if (request.kind === "fx_permission") {
    if (!(await client.answerFxPermission(id, { optionId: request.options[picks[0]![0]!]!.optionId })).ok) {
      throw new Error("Remote agent did not accept the answer");
    }
  } else if (!(await client.answerTmuxPrompt(id, { key: request.choices[picks[0]![0]!]!.key })).ok) {
    throw new Error("Remote agent did not accept the answer");
  }
  return { ok: true };
}

/** Only ordinary single-repository tasks in the selected remote Git root.
 *  A linked multi-repository task may read or write outside that root. */
export function inRemoteProject(task: Task, project: string): boolean {
  return task.workdir === project && !task.pipelineId && !task.pipelineParentId && !task.archivedAt
    && (task.repositories ?? []).every((repo) => repo.path === project);
}

export async function performSshWorkspaceAction(
  client: AgetorClient, request: SshWorkspaceAction, projectRoot = remoteGitRoot,
): Promise<unknown> {
  if (request.action === "connect") {
    const projects = await client.listProjects();
    return { projects: projects.slice(0, 250).map(({ name, path }) => ({ name, path })) };
  }
  const project = await projectRoot(request.project);
  if (request.action === "open") {
    const [{ harnesses, statuses }, tasks] = await Promise.all([
      client.listHarnesses(), client.listTasks({ archived: "exclude" }),
    ]);
    return {
      project,
      agents: harnesses.filter((agent) => agent.enabled && statuses.some((item) => item.harnessId === agent.id && item.available))
        .slice(0, 100).map(({ id, label }) => ({ id, label })),
      tasks: tasks.filter((task) => inRemoteProject(task, project)).slice(0, 250).map(summarize),
    };
  }
  if (request.action === "create") {
    const { harnesses, statuses } = await client.listHarnesses();
    if (!harnesses.some((agent) => agent.id === request.agent && agent.enabled)
      || !statuses.some((item) => item.harnessId === request.agent && item.available)) {
      throw new Error("Selected agent is not available on the remote host");
    }
    return summarize(await client.createTask({
      title: request.title, prompt: request.prompt, agent: request.agent, workdir: project,
      isolation: "worktree", column: "backlog",
    }));
  }
  const task = await client.getTask(request.task);
  if (!inRemoteProject(task, project)) throw new Error("Task does not belong to the selected remote project");
  switch (request.action) {
    case "detail": {
      const [{ events, hasMore }, pending] = await Promise.all([
        client.latestSshWorkspaceEvents(task.id), client.pendingInteractions(task.id),
      ]);
      const log = events.map((e) => `[${e.stream}] ${e.data}`).join("\n");
      return { task: summarize(task), log: log.slice(-MAX_LOG), more: hasMore || log.length > MAX_LOG,
        interactions: pending.filter((req) => req.taskId === task.id)
          .flatMap((req) => summarizeInteraction(req) ?? []).slice(0, 10),
      };
    }
    case "answer":
      return answerInteraction(client, task, request.interaction, request.picks);
    case "start":
      await client.startTask(task.id);
      return { ok: true };
    case "send": {
      if (task.pendingInteractionCount) throw new Error("This agent needs an answer before receiving another message");
      const run = resumableRunId(task, task.runId ? [] : await client.getRuns(task.id));
      if (!run) throw new Error("Start the remote task before sending a message");
      const sent = await client.sendInput(run, request.message);
      if (!sent.delivered) throw new Error(sent.reason || "Remote message was not delivered");
      return { ok: true };
    }
    case "cancel":
      if (runControl(task) !== "stop" || !task.runId) throw new Error("Task is not running");
      await client.cancelRun(task.runId);
      return { ok: true };
    case "diff": {
      const diff = await client.getDiff(task.id);
      const body = diff.files.map((file) => `${file.status} ${file.path}\n${file.binary ? "" : file.hunks}`).join("\n\n");
      return { diff: body.slice(0, MAX_LOG), more: body.length > MAX_LOG || diff.files.some((file) => file.truncated) };
    }
  }
}

async function remoteGitRoot(path: string): Promise<string> {
  const cwd = await realpath(path);
  const p = Bun.spawn(["git", "rev-parse", "--show-toplevel"], { cwd, stdout: "pipe", stderr: "ignore" });
  const [code, out] = await Promise.all([p.exited, new Response(p.stdout).text()]);
  if (code || !out.trim()) throw new Error("Remote path is not inside a Git checkout");
  return realpath(out.trimEnd());
}

/** Invoked via stdin over SSH; no request content is interpolated into flags. */
export async function serveSshWorkspace(): Promise<void> {
  try {
    const request = readSshWorkspaceAction(await readSshWorkspaceJson(Bun.stdin.stream(), 256 * 1024));
    const client = await getClient({ json: true, plain: true, noDaemon: false });
    const value = await performSshWorkspaceAction(client, request);
    process.stdout.write(JSON.stringify({ ok: true, value }));
  } catch (err) {
    process.stdout.write(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
  }
}
