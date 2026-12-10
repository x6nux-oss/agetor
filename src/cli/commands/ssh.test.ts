import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sshArguments } from "./ssh.ts";

describe("SSH argv", () => {
  test("uses host-key verification, remote development options and no forwarding", () => {
    expect(sshArguments(["devbox"], true)).toEqual([
      "-t", "-a", "-x", "-o", "ClearAllForwardings=yes",
      "-o", "StrictHostKeyChecking=yes", "-o", "ControlPath=none",
      "--", "devbox", "exec 'agetor'",
    ]);
    expect(sshArguments(["alice@devbox", "--", "--json", "ls"], true)[0]).toBe("-T");
    expect(sshArguments(["--tty", "devbox", "--", "attach", "T123"], false)[0]).toBe("-tt");
    expect(sshArguments(["--no-tty", "devbox"], true)[0]).toBe("-T");
  });

  test("rejects leading options, unknown flags and malformed argument separators", () => {
    for (const bad of [
      ["-oProxyCommand=evil"], ["a@-b"], ["a;b"], ["a b"], ["a@b@c"],
      ["devbox", "ls"], ["--cwd", "relative", "devbox"], ["--binary", "--tty", "devbox"],
      ["--tty", "--no-tty", "devbox"], ["devbox", "--", "x\0y"], [],
    ]) {
      expect(() => sshArguments(bad, false)).toThrow();
    }
  });

  test.skipIf(process.platform === "win32")("POSIX shell receives exact args and changes to the remote cwd", () => {
    const dir = mkdtempSync(join(tmpdir(), "agetor-ssh-"));
    try {
      const work = join(dir, "repo ' with spaces");
      const bin = join(dir, "agetor ' local");
      mkdirSync(work);
      writeFileSync(bin, '#!/bin/sh\nprintf "%s\\0" "$(pwd)" "$@"\n', { mode: 0o755 });
      const message = ["'quoted' \"twice\"", '$(false); * | & > < `false`', "中\n文", ""];
      const cmd = sshArguments(["--binary", bin, "--cwd", work, "devbox", "--", ...message], false).at(-1)!;
      const p = Bun.spawnSync(["sh", "-c", cmd]);
      expect(p.exitCode).toBe(0);
      expect(p.stdout.toString().split("\0")).toEqual([work, ...message, ""]);
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  });
});

describe("SSH CLI entry point", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { force: true, recursive: true });
    dir = undefined;
  });
  const cli = fileURLToPath(new URL("../index.ts", import.meta.url));

  test("help names prerequisites without invoking SSH", () => {
    for (const args of [["ssh", "--help"], ["help", "ssh"]]) {
      const p = Bun.spawnSync([process.execPath, cli, ...args]);
      expect(p.exitCode).toBe(0);
      expect(p.stdout.toString()).toContain("verified host key");
    }
  });

  test.skipIf(process.platform === "win32")("passes remote global flags unmodified and returns SSH status", () => {
    dir = mkdtempSync(join(tmpdir(), "agetor-ssh-fake-"));
    const fake = join(dir, "ssh");
    writeFileSync(fake, '#!/bin/sh\nprintf "%s\\n" "$@"\nexit 47\n', { mode: 0o755 });
    const p = Bun.spawnSync(
      [process.execPath, cli, "ssh", "devbox", "--", "--version", "--data-dir", "/srv/a b", "--help"],
      { env: { ...process.env, PATH: dir + ":" + process.env.PATH } },
    );
    expect(p.exitCode).toBe(47);
    expect(p.stdout.toString()).toContain("exec 'agetor' '--version' '--data-dir' '/srv/a b' '--help'");
  });
});
