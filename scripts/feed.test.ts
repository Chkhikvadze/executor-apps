// Runs scripts/feed.ts over a small catalog in a temporary directory, and checks the real list.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

function build(ids: readonly string[]) {
  const root = mkdtempSync(join(tmpdir(), "feed-test-"));
  try {
    for (const directory of ["scripts", "catalog"]) mkdirSync(join(root, directory));
    copyFileSync(join(import.meta.dirname, "feed.ts"), join(root, "scripts/feed.ts"));
    writeFileSync(join(root, "catalog/apps.json"), JSON.stringify(ids.map((id) => ({ id }))));
    for (const id of new Set(ids)) {
      const dir = join(root, "packages", id);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "package.json"), JSON.stringify({ name: `@executor.sh/${id}`, executor: { title: id } }));
      const app = { accounts: { user: { main: { provider: { auth: { key: { _tag: "secrets" } } } } } } };
      writeFileSync(join(dir, "index.ts"), `export default ${JSON.stringify(app)};`);
      writeFileSync(join(dir, "icon.ts"), "export const icons = [];");
    }
    const result = spawnSync("bun", [join(root, "scripts/feed.ts"), "--out", join(root, "feed")], { encoding: "utf8" });
    const index = join(root, "feed/index.json");
    return {
      status: result.status,
      output: result.stdout + result.stderr,
      ids: existsSync(index)
        ? (JSON.parse(readFileSync(index, "utf8")) as { apps: { id: string }[] }).apps.map(({ id }) => id)
        : undefined,
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("the feed lists each app once, in catalog order", () => {
  const { status, output, ids } = build(["maps", "blob"]);
  assert.equal(status, 0, output);
  assert.deepEqual(ids, ["maps", "blob"]);
});

test("a repeated id stops the feed and is named", () => {
  const { status, output, ids } = build(["maps", "blob", "maps"]);
  assert.notEqual(status, 0);
  assert.match(output, /lists more than once: maps/);
  assert.equal(ids, undefined);
});

test("catalog/apps.json lists each app once", () => {
  const listed = JSON.parse(readFileSync(join(import.meta.dirname, "../catalog/apps.json"), "utf8")) as { id: string }[];
  const seen = new Set<string>();
  assert.deepEqual(listed.map(({ id }) => id).filter((id) => seen.size === seen.add(id).size), []);
});
