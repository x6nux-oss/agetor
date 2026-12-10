import { test, expect } from "./fixtures";
import { gotoApp } from "./helpers";

test("opens an SSH project and controls the remote agent without a terminal", async ({ page, backend }) => {
  const project = "/srv/repo with spaces";
  const task = { id: "task-1", title: "Remote task", agent: "codex", column: "backlog", pending: 0 };
  const requests: { action: string; project?: string; task?: string }[] = [];
  await page.route("**/ssh-workspace", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: {
        "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "authorization, content-type",
      } });
      return;
    }
    const { target, request } = route.request().postDataJSON();
    expect(target).toEqual({ host: "my-devbox" });
    requests.push(request);
    let value: unknown;
    switch (request.action) {
      case "connect": value = { projects: [{ path: project, name: "Selected repo" }] }; break;
      case "open": value = { project, agents: [{ id: "codex", label: "Codex" }], tasks: requests.some((r) => r.action === "create") ? [task] : [] }; break;
      case "create": expect(request.agent).toBe("codex"); value = task; break;
      case "detail": value = { task, log: "Remote agent output", more: false, interactions: [] }; break;
      case "start": task.column = "running"; value = { ok: true }; break;
      case "send": expect(request.message).toBe("Follow up"); value = { ok: true }; break;
      case "diff": value = { diff: "+ remote changes", more: false }; break;
      case "cancel": task.column = "done"; value = { ok: true }; break;
      default: throw new Error(`Unexpected request: ${request.action}`);
    }
    await route.fulfill({ json: value, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  await gotoApp(page, backend.bootBase);
  await page.getByRole("button", { name: "SSH Remote Development" }).click();
  expect(requests).toHaveLength(0);
  await page.getByLabel("SSH host").fill("my-devbox");
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  await page.getByLabel("Registered projects").selectOption(project);
  await page.getByRole("button", { name: "Open project" }).click();
  await page.getByText("New remote task", { exact: true }).click();
  await page.getByLabel("Task title").fill(task.title);
  await page.getByLabel("Task prompt").fill("Update the tests");
  await page.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByText("Remote agent output")).toBeVisible();
  await page.getByRole("button", { name: "Start task" }).click();
  await expect(page.getByText("codex · running")).toBeVisible();
  await page.getByLabel("Message the remote agent").fill("Follow up");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByRole("button", { name: "Show code changes" }).click();
  await expect(page.getByText("+ remote changes")).toBeVisible();
  await page.getByRole("button", { name: "Stop task" }).click();
  await expect(page.getByText("Stop the remote task?")).toBeVisible();
  expect(requests.filter((r) => r.action === "cancel")).toHaveLength(0);
  await page.getByRole("button", { name: "Stop task" }).last().click();
  await expect(page.getByText("codex · done")).toBeVisible();
  expect(requests.filter((r) => r.action !== "connect").every((r) => r.project === project)).toBe(true);
});
