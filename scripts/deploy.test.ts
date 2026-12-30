// Runs scripts/deploy.sh with a stub `executor` that records every call, and a home directory
// holding a saved sign-in, to prove that it only ever writes to the server it started.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const script = join(import.meta.dirname, "deploy.sh");
const stub = `#!/usr/bin/env bash
signin=no; [ -e "$HOME/.local/state/executor/auth" ] && signin=yes
echo "$* signin=$signin token=\${EXECUTOR_ACCESS_TOKEN:-} profile=\${EXECUTOR_PROFILE:-}" >> "$STUB_LOG"
case "$1 $2" in
  "serve --stdio") echo $$ > "$STUB_LOG.pid"; echo '{"url":"http://127.0.0.1:65001"}'; exec cat >/dev/null ;;
  "whoami --host") echo "\${STUB_WHOAMI:-{\\"host\\":\\"http://127.0.0.1:65001\\",\\"organization\\":null\\}}" ;;
  "apps create") [ -z "\${STUB_HANG:-}" ] || exec sleep 60; echo '{"id":"app_1"}' ;;
  "apps source") echo '{"revision":{"commit":"abc"}}' ;;
  "apps deploy") [ -z "\${STUB_FAIL:-}" ] || { echo '{"error":{"message":"build broke"}}'; exit 1; }; echo '{}' ;;
esac
`;

async function deploy(env: Record<string, string>, signal?: NodeJS.Signals) {
  const root = mkdtempSync(join(tmpdir(), "deploy-test-"));
  try {
    const [bin, home, temporary] = ["bin", "home", "tmp"].map((name) => join(root, name)) as [string, string, string];
    for (const directory of [bin, temporary, join(home, ".local/state/executor/auth")]) mkdirSync(directory, { recursive: true });
    writeFileSync(join(bin, "executor"), stub);
    chmodSync(join(bin, "executor"), 0o755);
    const log = join(root, "log");
    const calls = () => (existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : []);
    const { EXECUTOR_HOST: _, ...inherited } = process.env;
    const child = spawn(script, ["resend"], {
      env: { ...inherited, PATH: `${bin}:${process.env.PATH}`, HOME: home, TMPDIR: temporary, STUB_LOG: log, ...env },
    });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    const closed = new Promise<number | null>((resolve) => child.on("close", resolve));
    if (signal) {
      while (!calls().some((call) => call.startsWith("apps create"))) await new Promise((resolve) => setTimeout(resolve, 20));
      child.kill(signal);
    }
    const code = await closed;
    assert.deepEqual(readdirSync(temporary), [], "the throwaway directory is deleted");
    if (existsSync(`${log}.pid`))
      assert.throws(() => process.kill(Number(readFileSync(`${log}.pid`, "utf8")), 0), "the server has stopped");
    return { code, output, calls: calls() };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

for (const host of ["https://api.executor.sh", "https://executor.example.com", "http://127.0.0.1:4399"])
  test(`refuses EXECUTOR_HOST=${host} without running the CLI`, async () => {
    const { code, output, calls } = await deploy({ EXECUTOR_HOST: host });
    assert.equal(code, 2);
    assert.match(output, /DEPLOY REFUSED/);
    assert.deepEqual(calls, []);
  });

test("deploys only to its own server, without the saved sign-in or inherited credentials", async () => {
  const { code, output, calls } = await deploy({ EXECUTOR_ACCESS_TOKEN: "hosted", EXECUTOR_PROFILE: "work" });
  assert.equal(code, 0, output);
  assert.equal(calls.length, 5);
  for (const call of calls) assert.match(call, / signin=no token= profile=$/);
  for (const call of calls.slice(1)) assert.match(call, / --host http:\/\/127\.0\.0\.1:65001 /);
});

for (const whoami of [
  { host: "https://api.executor.sh", organization: { slug: "executor" } },
  { host: "http://127.0.0.1:65001", organization: { slug: "executor" } },
])
  test(`refuses before writing when the CLI reports ${JSON.stringify(whoami)}`, async () => {
    const { code, output, calls } = await deploy({ STUB_WHOAMI: JSON.stringify(whoami) });
    assert.equal(code, 2);
    assert.match(output, /DEPLOY REFUSED/);
    assert.equal(calls.length, 2);
  });

test("cleans up after a failed deploy and reports it", async () => {
  const { code, output } = await deploy({ STUB_FAIL: "1" });
  assert.equal(code, 1);
  assert.match(output, /resend: DEPLOY FAILED could not deploy: build broke/);
});

for (const [signal, expected] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]] as const)
  test(`cleans up after ${signal}`, async () => {
    assert.equal((await deploy({ STUB_HANG: "1" }, signal)).code, expected);
  });
