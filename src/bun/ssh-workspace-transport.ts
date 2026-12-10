import { coreSpawn } from "./core-spawn.ts";
import { sshArguments } from "../cli/commands/ssh.ts";
import { readSshWorkspaceAction, readSshWorkspaceText, SSH_WORKSPACE_LIMIT } from "../shared/ssh-workspace.ts";

/** Local desktop transport. Only a named internal protocol goes into the
 *  remote command; project paths and user content are serialized on stdin. */
export async function runSshWorkspace(input: unknown, signal?: AbortSignal): Promise<unknown> {
  if (!input || typeof input !== "object") throw new Error("Invalid SSH workspace target");
  const { target, request } = input as Record<string, unknown>;
  if (!target || typeof target !== "object") throw new Error("Invalid SSH workspace target");
  const { host, binary } = target as Record<string, unknown>;
  if (typeof host !== "string" || host.length > 255 ||
    (binary !== undefined && (typeof binary !== "string" || binary.length > 4096))) {
    throw new Error("Invalid SSH workspace target");
  }
  const action = readSshWorkspaceAction(request);
  const argv = sshArguments(["--no-tty", ...(binary ? ["--binary", binary] : []), host, "--", "__ssh-workspace"], false);
  if (signal?.aborted) throw new Error("SSH workspace request was cancelled");
  const ssh = Bun.which("ssh");
  if (!ssh) throw new Error("OpenSSH client (ssh) was not found on PATH");
  const child = coreSpawn([ssh, "-o", "BatchMode=yes", "-o", "ConnectTimeout=8", ...argv], {
    stdin: new Blob([JSON.stringify(action)]),
    stdout: "pipe",
    stderr: "pipe",
  });
  let expired = false;
  const stop = () => { try { child.kill("SIGKILL"); } catch { /* already exited */ } };
  const timer = setTimeout(() => { expired = true; stop(); }, 30_000);
  signal?.addEventListener("abort", stop, { once: true });
  try {
    if (!(child.stdout instanceof ReadableStream) || !(child.stderr instanceof ReadableStream)) {
      throw new Error("SSH output pipes are unavailable");
    }
    const [stdout, stderr, code] = await Promise.all([
      readSshWorkspaceText(child.stdout, SSH_WORKSPACE_LIMIT),
      readSshWorkspaceText(child.stderr, 8192),
      child.exited,
    ]);
    if (expired || signal?.aborted) throw new Error("SSH request stopped; refresh before repeating an action that may already have run");
    if (code !== 0) {
      // SSH output can contain arbitrary remote text; render it only as text.
      throw new Error(stderr.trim().slice(0, 1200) || `SSH exited with status ${code}`);
    }
    const reply = JSON.parse(stdout) as { ok?: boolean; value?: unknown; error?: string };
    if (reply.ok !== true) throw new Error(reply.error?.slice(0, 1200) || "Remote Agetor did not complete the request");
    return reply.value;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
    stop();
  }
}
