// Runs scripts/ci-packages.sh in a small repository whose check and deploy scripts are stubs, to
// prove which failures block a pull request.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";

// `check` in a package says what its check prints; an empty file passes. `flaky` fails once.
const check = `#!/usr/bin/env bash
[ "$1" = --no-deploy ] && shift
dir="$(cd "$(dirname "$0")/.." && pwd)/packages/$1"
if [ -e "$dir/flaky" ]; then rm "$dir/flaky"; echo "$1: timed out"; exit 1; fi
[ -s "$dir/check" ] && { cat "$dir/check"; exit 1; }
echo "$1: typecheck ok"
`;
const deploy = `#!/usr/bin/env bash
status=0
for name in "$@"; do
  file="$(cd "$(dirname "$0")/.." && pwd)/packages/$name/deploy"
  if [ -s "$file" ]; then cat "$file"; status=1; else echo "$name: deployed to a throwaway Executor"; fi
done
exit $status
`;
// `bun test` fails for a test file that says so.
const bun = `#!/usr/bin/env bash
[ "$1" = test ] || exit 0
shift; status=0
for file in "$@"; do echo "ran $file"; grep -q FAIL "$file" && status=1; done
exit $status
`;
type Packages = Record<string, Record<string, string>>;

function run(before: Packages, after: Packages, names: readonly string[]) {
  const root = mkdtempSync(join(tmpdir(), "ci-packages-test-"));
  const git = (...args: string[]) => {
    const result = spawnSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.com", ...args], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const write = (packages: Packages) => {
    rmSync(join(root, "packages"), { recursive: true, force: true });
    for (const [name, files] of Object.entries(packages)) {
      mkdirSync(join(root, "packages", name), { recursive: true });
      for (const [file, content] of Object.entries({ "index.ts": "", ...files })) {
        mkdirSync(dirname(join(root, "packages", name, file)), { recursive: true });
        writeFileSync(join(root, "packages", name, file), content);
      }
    }
  };
  try {
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, "bin"));
    copyFileSync(join(import.meta.dirname, "ci-packages.sh"), join(root, "scripts/ci-packages.sh"));
    writeFileSync(join(root, "scripts/check.sh"), check);
    writeFileSync(join(root, "scripts/deploy.sh"), deploy);
    writeFileSync(join(root, "bin/bun"), bun);
    for (const file of ["scripts/ci-packages.sh", "scripts/check.sh", "scripts/deploy.sh", "bin/bun"])
      chmodSync(join(root, file), 0o755);
    git("init", "-q");
    write(before);
    git("add", "-A");
    git("commit", "-qm", "before");
    const base = git("rev-parse", "HEAD");
    write(after);
    const result = spawnSync(join(root, "scripts/ci-packages.sh"), [base, ...names], {
      encoding: "utf8",
      env: { ...process.env, CI_RETRY_SECONDS: "0", PATH: `${join(root, "bin")}:${process.env.PATH}` },
    });
    return { status: result.status, output: result.stdout + result.stderr };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("passes when every package checks and deploys", () => {
  const { status, output } = run({}, { a: {}, b: {} }, ["a", "b"]);
  assert.equal(status, 0, output);
  assert.match(output, /a: deployed[^]*b: deployed[^]*checked 2 packages/u);
});

test("blocks a failure the change causes, and still checks the other packages", () => {
  const { status, output } = run({ a: {}, b: {} }, { a: { check: "a: TYPECHECK FAILED\n" }, b: {} }, ["a", "b"]);
  assert.equal(status, 1, output);
  assert.match(output, /::error title=a::a: TYPECHECK FAILED/u);
  assert.match(output, /b: deployed/u);
});

test("blocks a new package that fails, and one that fails to deploy", () => {
  assert.equal(run({}, { a: { check: "a: FAILED\n" } }, ["a"]).status, 1);
  assert.equal(run({ a: {} }, { a: { deploy: "a: DEPLOY FAILED\n" } }, ["a"]).status, 1);
});

test("blocks a failure that differs from the one before the change", () => {
  const before = { a: { check: "index.ts(1,1): old error\na: TYPECHECK FAILED\n" } };
  const after = { a: { check: "index.ts(9,9): new error\na: TYPECHECK FAILED\n" } };
  const { status } = run(before, after, ["a"]);
  assert.equal(status, 1);
});

test("reports a failure the base commit has too, without blocking", () => {
  for (const file of ["check", "deploy"]) {
    const same = { a: { [file]: "a: service is down\n" } };
    const { status, output } = run(same, same, ["a"]);
    assert.equal(status, 0, output);
    assert.match(output, /::warning title=a::/u);
  }
});

test("runs a package's own tests, nested ones too, and blocks when one fails", () => {
  for (const file of ["send.test.ts", "tools/send.test.ts"]) {
    const { status, output } = run({ a: {} }, { a: { [file]: "FAIL" }, b: { "b.test.ts": "FAIL" } }, ["a"]);
    assert.equal(status, 1, output);
    assert.ok(output.includes(`ran ./packages/a/${file}`), output);
    assert.ok(!output.includes("b.test.ts"), output);
  }
  assert.equal(run({ a: {} }, { a: { "send.test.ts": "" } }, ["a"]).status, 0);
});

test("runs another package's test that imports the changed one, once", () => {
  const importing = 'import a from "../a/index.ts"; // FAIL';
  const { status, output } = run({}, { a: {}, ab: {}, b: { "b.test.ts": importing } }, ["a"]);
  assert.equal(status, 1, output);
  assert.equal(output.split("ran ./packages/b/b.test.ts").length - 1, 2, output); // with its one retry
  assert.equal(run({}, { a: {}, ab: {}, b: { "b.test.ts": importing } }, ["ab"]).status, 0);
});

test("tries a failure once more", () => {
  const { status, output } = run({ a: {} }, { a: { flaky: "yes" } }, ["a"]);
  assert.equal(status, 0, output);
});
