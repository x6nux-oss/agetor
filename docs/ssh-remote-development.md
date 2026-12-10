# Develop on a remote machine over SSH

In the desktop board, select **SSH Remote Development**, enter an OpenSSH
alias, and choose a registered project or enter an absolute path inside an
existing remote Git repository. The workspace shows that project's ordinary
tasks and the remote host's enabled, available agents. Create and start
a task there, send follow-ups, answer supported option cards, inspect recent
output and Git changes, or stop the task after confirmation. Use **Refresh**
to load new output. This workspace does not mix local tasks with remote tasks;
it does not show pipelines, multi-repository tasks or the complete native
terminal interface. Some interactive forms (for example enter/code prompts
or free-text answers with no choices) still require the remote terminal.

Install matching SSH-workspace-capable Agetor builds locally and remotely.
The desktop path uses key authentication without interactive SSH prompts;
load the key in your local OpenSSH agent when required. It refuses unverified
hosts, sends requests over SSH and creates no public HTTP listener, tunnel or
Companion pairing. An interrupted request may have already been carried out;
refresh the remote workspace before repeating a mutation.

As a terminal alternative, `agetor ssh` opens the existing terminal dashboard or runs a single Agetor
command on an SSH host. The remote machine runs the Agetor core and the
selected CLI agent, and owns the Git checkouts, worktrees, sessions and
credentials. It is not a checkout synchronizer or a desktop window. It does
not open a public Agetor listener or use Companion pairing.

## Set up the remote host

1. Create an OpenSSH config alias such as `devbox`. Use normal OpenSSH key,
   password, jump-host and port settings. Verify the host key fingerprint
   using a trusted source and enroll it with your regular SSH client before
   using Agetor. Agetor refuses unknown or changed keys.
2. Install the Agetor CLI, Git and the agent you want **on the remote
   machine**. Sign in to the agent there. If the selected harness needs
   tmux, install it remotely as well. Clone or otherwise prepare the remote
   project as the SSH user.
3. Make sure `agetor` is on the path for a non-interactive SSH command, or
   supply its absolute remote path with `--binary`. The remote login shell
   must support POSIX shell quoting and commands.

The regular CLI release installer may not offer your Linux architecture.
On a supported Linux x64/arm64 target, from a source checkout with Bun:

```sh
bun install --frozen-lockfile
bun run build:cli
```

This produces `artifacts/agetor-linux-x64` or
`artifacts/agetor-linux-arm64`. Install the binary on the remote host, then
use its installed path if it isn't in the SSH session's path.

## Open the dashboard or send remote commands

```sh
# Launch the remote terminal dashboard.
agetor ssh --cwd /srv/src/project devbox

# Tasks and the checkout below are on the remote host.
agetor ssh --cwd /srv/src/project devbox -- add --title "Fix tests" --prompt "Run and fix the tests" --start
agetor ssh devbox -- ls --json
agetor ssh devbox -- logs TASK_ID
agetor ssh devbox -- attach TASK_ID

# A nonstandard remote installation, or explicit core data directory:
agetor ssh --binary /home/alice/.local/bin/agetor alice@devbox -- --data-dir /srv/agetor-data ps
```

`--cwd` sets the remote invocation's working directory. The CLI uses it as
a project candidate for commands such as `add`. The dashboard still shares
its board and projects with that remote core; choose the intended project
when prompted. Flags after `--` are arguments for remote Agetor. Paths,
including reference paths and prompt files, refer to the remote machine.

If both local input and output are terminals, the connection requests a
remote terminal unless using JSON output. Use `--no-tty` for scripting
or `--tty` for an interactive command that must allocate one. No SSH agent
or X11 forwarding or configured port forwards are enabled by this command.

If SSH drops, reconnect to the same host and use `ls` or `logs` to inspect
the remote core. SSH does not itself cancel a task; whether a detached
agent survives depends on the remote core, harness and daemon policy.
For a long-running development box, configure the remote core using
Agetor's existing daemon/background support where available, and check it
with `agetor ssh devbox -- daemon status`.
