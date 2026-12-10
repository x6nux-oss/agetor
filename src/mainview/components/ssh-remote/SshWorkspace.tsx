import { useTranslations } from "@/lib/i18n/react";
import { useId, useRef, useState, type FormEvent } from "react";
import { Dialog, DialogBody, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useConfirm } from "@/components/ui/confirm";
import { COLUMNS } from "../../../shared/types";
import { api } from "@/lib/api";
import type {
  SshAgent, SshInteraction, SshProject, SshTask, SshTaskDetail, SshWorkspaceAction, SshWorkspaceTarget,
} from "../../../shared/ssh-workspace";

interface OpenWorkspace { project: string; agents: SshAgent[]; tasks: SshTask[] }
const button = "rounded border px-3 py-1.5 text-sm hover:bg-muted disabled:opacity-50";
const input = "w-full rounded border bg-background px-2 py-1.5 text-sm";

export function SshWorkspace() {
  const agtText = useTranslations();
  const [open, setOpen] = useState(false);
  return <>
    <button className={button} type="button" onClick={() => setOpen(true)}>{agtText("SSH Remote Development")}</button>
    {open && <WorkspaceDialog onClose={() => setOpen(false)} />}
  </>;
}

function WorkspaceDialog({ onClose }: { onClose: () => void }) {
  const agtText = useTranslations();
  const titleId = useId();
  const confirm = useConfirm();
  const [host, setHost] = useState("");
  const [binary, setBinary] = useState("");
  const [target, setTarget] = useState<SshWorkspaceTarget>();
  const [projects, setProjects] = useState<SshProject[]>([]);
  const [path, setPath] = useState("");
  const [workspace, setWorkspace] = useState<OpenWorkspace>();
  const [selected, setSelected] = useState<SshTaskDetail>();
  const [diff, setDiff] = useState<{ diff: string; more: boolean }>();
  const [agent, setAgent] = useState("");
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);

  const run = async (fn: () => Promise<void>) => {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError("");
    try { await fn(); } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { lock.current = false; setBusy(false); }
  };
  const connect = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const chosen = { host: host.trim(), ...(binary.trim() ? { binary: binary.trim() } : {}) };
      const result = await api.sshWorkspace<{ projects: SshProject[] }>(chosen, { action: "connect" });
      setTarget(chosen); setProjects(result.projects); setPath(""); setWorkspace(undefined); setSelected(undefined); setDiff(undefined);
    });
  };
  const openProject = async (on: SshWorkspaceTarget, project: string) => {
    const next = await api.sshWorkspace<OpenWorkspace>(on, { action: "open", project });
    setWorkspace(next);
    setAgent((last) => next.agents.some((a) => a.id === last) ? last : next.agents[0]?.id ?? "");
  };
  const readTask = async (on: SshWorkspaceTarget, project: string, task: string) => {
    setDiff(undefined);
    setSelected(await api.sshWorkspace<SshTaskDetail>(on, { action: "detail", project, task }));
  };
  const changeTask = (action: "start" | "send" | "cancel") => {
    if (!target || !workspace || !selected) return;
    const { project } = workspace;
    const { id: task } = selected.task;
    void run(async () => {
      if (action === "cancel" && !await confirm({
        title: agtText("Stop the remote task?"),
        description: selected.task.title,
        confirmLabel: agtText("Stop task"),
        variant: "destructive",
      })) return;
      const request: SshWorkspaceAction = action === "send"
        ? { action, project, task, message } : { action, project, task };
      await api.sshWorkspace(target, request);
      if (action === "send") setMessage("");
      await readTask(target, project, task);
      await openProject(target, project);
    });
  };

  return <Dialog open onClose={onClose} labelledBy={titleId} closeOnBackdrop={false} className="w-[min(56rem,94vw)] max-w-none">
    <DialogHeader className="flex items-start justify-between">
      <DialogTitle id={titleId}>{agtText("SSH Remote Development")}</DialogTitle>
      <button type="button" className={button} onClick={onClose}>{agtText("Close")}</button>
    </DialogHeader>
    <DialogBody className="max-h-[75vh] space-y-4 overflow-y-auto">
      <p className="text-sm text-muted-foreground">
        {agtText("Connect with a verified OpenSSH host alias and key. The project, agent, and tasks stay on the remote host.")}
      </p>
      <form onSubmit={connect} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[1fr_2fr_auto]">
        <label className="text-sm">{agtText("SSH host")}<input value={host} className={input} required disabled={busy} onChange={(e) => setHost(e.target.value)} /></label>
        <label className="text-sm">{agtText("Remote Agetor binary (optional)")}<input value={binary} className={input} disabled={busy} onChange={(e) => setBinary(e.target.value)} /></label>
        <button type="submit" className={button} disabled={busy}>{agtText("Connect")}</button>
      </form>
      {busy && <p role="status" className="text-sm">{agtText("Contacting remote Agetor…")}</p>}
      {error && <p role="alert" className="whitespace-pre-wrap text-sm text-destructive">{error}</p>}
      {target && <section className="space-y-3 rounded border p-3">
        <h3 className="font-medium">{agtText("Remote projects: {host}", { host: target.host })}</h3>
        {projects.length > 0 && <label className="block text-sm">{agtText("Registered projects")}
          <select className={input} value={projects.some((p) => p.path === path) ? path : ""} onChange={(e) => setPath(e.target.value)} disabled={busy}>
            <option value="">{agtText("Choose a project")}</option>
            {projects.map((p) => <option key={p.path} value={p.path}>{p.name} ({p.path})</option>)}
          </select>
        </label>}
        <form className="flex items-end gap-2" onSubmit={(e) => {
          e.preventDefault(); void run(async () => { await openProject(target, path.trim()); setSelected(undefined); setDiff(undefined); });
        }}>
          <label className="grow text-sm">{agtText("Remote Git directory")}<input className={input} required value={path} onChange={(e) => setPath(e.target.value)} disabled={busy} /></label>
          <button type="submit" className={button} disabled={busy}>{agtText("Open project")}</button>
        </form>
      </section>}
      {target && workspace && <section className="space-y-3 rounded border p-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="min-w-0 break-all font-medium">{workspace.project}</h3>
          <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
            await openProject(target, workspace.project);
            if (selected) await readTask(target, workspace.project, selected.task.id);
          })}>{agtText("Refresh")}</button>
        </div>
        {workspace.agents.length ? <details>
          <summary className="cursor-pointer text-sm font-medium">{agtText("New remote task")}</summary>
          <form className="mt-2 grid gap-2" onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const created = await api.sshWorkspace<SshTask>(target, { action: "create", project: workspace.project, title, prompt, agent });
              setTitle(""); setPrompt("");
              await readTask(target, workspace.project, created.id);
              await openProject(target, workspace.project);
            });
          }}>
            <label className="text-sm">{agtText("Remote agent")}<select className={input} value={agent} onChange={(e) => setAgent(e.target.value)} disabled={busy}>
              {workspace.agents.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select></label>
            <label className="text-sm">{agtText("Task title")}<input className={input} required maxLength={500} value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy} /></label>
            <label className="text-sm">{agtText("Task prompt")}<textarea className={input} required maxLength={32000} rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} disabled={busy} /></label>
            <button className={button} disabled={busy || !agent}>{agtText("Create task")}</button>
          </form>
        </details> : <p className="text-sm">{agtText("No available agents. Install and sign in to an agent on the remote host.")}</p>}
        <label className="block text-sm">{agtText("Remote tasks")}
          <select className={input} value={selected?.task.id ?? ""} disabled={busy} onChange={(e) => {
            const task = e.target.value;
            if (task) void run(() => readTask(target, workspace.project, task));
            else { setSelected(undefined); setDiff(undefined); }
          }}>
            <option value="">{agtText("Choose a task")}</option>
            {workspace.tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
        </label>
      </section>}
      {target && workspace && selected && <section className="space-y-3 rounded border p-3" aria-label={agtText("Remote task details")}>
        <h3 className="font-medium">{selected.task.title}</h3>
        <p className="text-sm text-muted-foreground">{selected.task.agent} · {agtText(COLUMNS.find((column) => column.id === selected.task.column)?.label ?? selected.task.column)}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={busy || ["running", "blocked"].includes(selected.task.column)} onClick={() => changeTask("start")}>{agtText("Start task")}</button>
          <button type="button" className={button} disabled={busy || !["running", "blocked"].includes(selected.task.column)} onClick={() => changeTask("cancel")}>{agtText("Stop task")}</button>
          <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
            setDiff(await api.sshWorkspace<{ diff: string; more: boolean }>(target, { action: "diff", project: workspace.project, task: selected.task.id }));
          })}>{agtText("Show code changes")}</button>
        </div>
        {diff && <><pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs">{diff.diff || agtText("No code changes")}</pre>
          {diff.more && <p className="text-sm">{agtText("Some changes are not shown.")}</p>}</>}
        <h4 className="text-sm font-medium">{agtText("Recent agent output")}</h4>
        <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-muted p-2 text-xs">{selected.log || agtText("No output yet")}</pre>
        {selected.more && <p className="text-sm">{agtText("Showing the latest output only.")}</p>}
        {selected.interactions.map((card) => <RemoteAnswer key={card.id} card={card} busy={busy} submit={(picks) => {
          void run(async () => {
            await api.sshWorkspace(target, { action: "answer", project: workspace.project, task: selected.task.id, interaction: card.id, picks });
            await readTask(target, workspace.project, selected.task.id);
          });
        }} />)}
        {selected.task.pending > 0 && <p className="text-sm">{agtText("The remote agent is waiting for an answer.")}</p>}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); changeTask("send"); }}>
          <label className="grow text-sm">{agtText("Message the remote agent")}<textarea className={input} required maxLength={32000} value={message} onChange={(e) => setMessage(e.target.value)} disabled={busy || selected.task.pending > 0} /></label>
          <button className={button} disabled={busy || selected.task.pending > 0 || !message.trim()}>{agtText("Send")}</button>
        </form>
      </section>}
    </DialogBody>
  </Dialog>;
}

function RemoteAnswer({ card, busy, submit }: { card: SshInteraction; busy: boolean; submit: (picks: number[][]) => void }) {
  const agtText = useTranslations();
  const [picks, setPicks] = useState<number[][]>(() => card.questions.map(() => []));
  return <form className="space-y-2 rounded border p-2" onSubmit={(e) => { e.preventDefault(); submit(picks); }}>
    <h4 className="text-sm font-medium">{agtText("Remote agent question")}</h4>
    {card.detail && <pre className="max-h-40 overflow-auto whitespace-pre-wrap text-xs">{card.detail}</pre>}
    {card.questions.map((question, i) => <fieldset key={i} disabled={busy} className="space-y-1">
      <legend className="text-sm">{question.prompt}</legend>
      {question.options.map((option, n) => <label key={n} className="flex items-start gap-2 text-sm">
        <input type={question.multi ? "checkbox" : "radio"} name={`remote-${card.id}-${i}`}
          checked={picks[i]?.includes(n) ?? false} onChange={() => setPicks((current) => current.map((row, j) =>
            j !== i ? row : !question.multi ? [n] : row.includes(n) ? row.filter((v) => v !== n) : [...row, n],
          ))} />
        {option}
      </label>)}
    </fieldset>)}
    <button className={button} disabled={busy || !picks.length || picks.some((row) => row.length === 0)}>{agtText("Send answer")}</button>
  </form>;
}
