import { expect, test } from "bun:test";
import { readSshWorkspaceAction, readSshWorkspaceText } from "../../shared/ssh-workspace.ts";
import type { AgetorClient } from "../api-client.ts";
import { makeTask } from "../test-fixtures.ts";
import { inRemoteProject, performSshWorkspaceAction } from "./ssh-workspace.ts";

const root = "/srv/ssh project";
const task = makeTask({ id: "remote-task", workdir: root, title: "Remote Task", runId: "run", column: "running" });
const asClient = (stub: Partial<AgetorClient>) => stub as AgetorClient;
const gitRoot = async () => root;

test("workspace request rejects unregistered actions, unsafe task IDs and unbounded output", async () => {
  expect(() => readSshWorkspaceAction({ action: "exec", command: "ls" })).toThrow();
  expect(() => readSshWorkspaceAction({ action: "open", project: "relative" })).toThrow();
  expect(() => readSshWorkspaceAction({ action: "detail", project: root, task: "../other" })).toThrow();
  expect(() => readSshWorkspaceAction({ action: "answer", project: root, task: "task", interaction: "q", picks: [[-1]] })).toThrow();
  expect(await readSshWorkspaceText(new Response("中文").body, 6)).toBe("中文");
  await expect(readSshWorkspaceText(new Response("中文").body, 5)).rejects.toThrow("too large");
});

test("open returns only selected single-project rows and available agent labels, never agent credentials", async () => {
  const malicious = makeTask({ id: "malicious", workdir: "/different" });
  const fixture = asClient({
    listTasks: async () => [malicious, task],
    listHarnesses: async () => ({
      harnesses: [{ id: "a", label: "Agent", enabled: true, env: { SECRET: "secret" } }, { id: "b", label: "Agent B", enabled: true }],
      statuses: [{ harnessId: "a", available: true }, { harnessId: "b", available: false }],
    }) as unknown as Awaited<ReturnType<AgetorClient["listHarnesses"]>>,
  });
  const result = await performSshWorkspaceAction(fixture, { action: "open", project: root }, gitRoot);
  expect(result).toEqual({ project: root, agents: [{ id: "a", label: "Agent" }],
    tasks: [{ id: task.id, title: task.title, agent: task.agent, column: "running", pending: 0 }] });
});

test("all task actions deny mutations and reads outside the repository", async () => {
  const fixture = asClient({ getTask: async () => makeTask({ workdir: "/other" }) });
  for (const action of ["detail", "start", "cancel", "diff"] as const) {
    await expect(performSshWorkspaceAction(fixture, { action, project: root, task: "outside" }, gitRoot))
      .rejects.toThrow("does not belong");
  }
  await expect(performSshWorkspaceAction(fixture, { action: "send", project: root, task: "outside", message: "test" }, gitRoot))
    .rejects.toThrow("does not belong");
  expect(inRemoteProject({ ...task, workdir: "/srv/ssh project/hijack" }, root)).toBe(false);
  expect(inRemoteProject({ ...task, pipelineId: "pipeline" }, root)).toBe(false);
});

test("task mutations operate against the verified remote ID and return the API outcome", async () => {
  const rows: unknown[] = [];
  const fixture = asClient({
    getTask: async () => task,
    startTask: async (id) => { rows.push(["start", id]); return { runId: "run" }; },
    sendInput: async (id, message) => { rows.push(["send", id, message]); return { delivered: true }; },
    cancelRun: async (id) => { rows.push(["cancel", id]); return { ok: true }; },
  });
  for (const action of ["start", "cancel"] as const) {
    expect(await performSshWorkspaceAction(fixture, { action, project: root, task: task.id }, gitRoot)).toEqual({ ok: true });
  }
  expect(await performSshWorkspaceAction(fixture, { action: "send", project: root, task: task.id, message: "--no-daemon 中文" }, gitRoot)).toEqual({ ok: true });
  expect(rows).toEqual([["start", task.id], ["cancel", "run"], ["send", "run", "--no-daemon 中文"]]);
});
