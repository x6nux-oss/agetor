import { spawn } from "node:child_process";
import { constants } from "node:os";

export const SSH_USAGE = `usage: agetor ssh [--cwd <absolute-path>] [--binary <absolute-path>] [--tty | --no-tty] <host> [-- <agetor args…>]

  Run Agetor on an SSH host. With no remote arguments, open its live dashboard.
  The remote host runs the core and agents and owns all worktrees and files.
  Use an OpenSSH config alias (or user@host), with a verified host key.
  Flags after -- go to the remote CLI, not to SSH. Paths are remote POSIX paths.
`;

function shQuote(value: string): string {
  if (value.includes("\0")) throw new Error("SSH arguments cannot contain NUL");
  return "'" + value.replaceAll("'", "'\\''") + "'";
}

/** Build local argv and one POSIX-shell command; ssh does not preserve remote argv. */
export function sshArguments(args: string[], interactive: boolean): string[] {
  let cwd: string | undefined;
  let bin = "agetor";
  let tty: string | undefined;
  let i = 0;
  for (; i < args.length && args[i]!.startsWith("-"); i++) {
    const flag = args[i];
    switch (flag) {
      case "--cwd":
      case "--binary": {
        const value = args[++i];
        if (!value?.startsWith("/")) throw new Error(`${flag} needs an absolute remote POSIX path`);
        if (flag === "--cwd") cwd = value;
        else bin = value;
        break;
      }
      case "--tty":
      case "--no-tty":
        if (tty) throw new Error("specify at most one of --tty and --no-tty");
        tty = flag === "--tty" ? "-tt" : "-T";
        break;
      default:
        throw new Error(SSH_USAGE.split("\n")[0]);
    }
  }
  const host = args[i++];
  // Accept OpenSSH aliases, user@host and IPv6 (including bracketed).
  // Reject shell metacharacters and any token that could be an SSH option.
  if (!host || !/^(?:[a-zA-Z0-9_.][a-zA-Z0-9_.-]*@)?(?:[a-zA-Z0-9_][a-zA-Z0-9_.:%-]*|\[[a-fA-F0-9:.%a-zA-Z_-]+\])$/.test(host)) {
    throw new Error("specify a valid SSH host or config alias, e.g. devbox or alice@devbox");
  }
  if (i < args.length && args[i++] !== "--") {
    throw new Error("put -- before remote Agetor arguments");
  }
  const remote = args.slice(i);
  const command = `${cwd === undefined ? "" : `cd ${shQuote(cwd)} && `}exec ${[bin, ...remote].map(shQuote).join(" ")}`;
  // No agent/X11 forwarding or configured forwards. Never auto-trust a new
  // host key: the user must verify it via OpenSSH before using this command.
  const machineOutput = remote.includes("--json");
  return [
    tty ?? (interactive && !machineOutput ? "-t" : "-T"),
    "-a", "-x", "-o", "ClearAllForwardings=yes", "-o", "StrictHostKeyChecking=yes",
    // Reusing an existing multiplexed session could skip verification above.
    "-o", "ControlPath=none",
    "--", host, command,
  ];
}

export async function cmdSsh(args: string[]): Promise<void> {
  const sshArgs = sshArguments(args, Boolean(process.stdin.isTTY && process.stdout.isTTY));
  await new Promise<void>((resolve, reject) => {
    const proc = spawn("ssh", sshArgs, { stdio: "inherit", shell: false });
    proc.once("error", (error: NodeJS.ErrnoException) => {
      reject(error.code === "ENOENT"
        ? new Error("OpenSSH client (ssh) was not found on PATH")
        : error);
    });
    proc.once("close", (code, signal) => {
      process.exitCode = code ?? (signal ? 128 + constants.signals[signal] : 1);
      resolve();
    });
  });
}
