import assert from "node:assert/strict";
import { test } from "node:test";
import { packagesToCheck, samples, shards } from "./ci-plan.ts";

const all = () => true;

test("checks each changed package once, and nothing for text beside them", () => {
  assert.deepEqual(
    packagesToCheck(["packages/b/index.ts", "packages/a/icon.ts", "packages/b/README.md", "README.md"], all),
    ["a", "b"],
  );
  assert.deepEqual(packagesToCheck(["README.md", "catalog/apps.json"], all), []);
});

test("skips a package the change deletes", () => {
  assert.deepEqual(packagesToCheck(["packages/gone/index.ts", "packages/a/index.ts"], (name) => name !== "gone"), ["a"]);
});

test("refuses a package name the workflow would split or read as something else", () => {
  for (const name of ["gmail twitter", "$(id)", "--no-deploy", "Gmail", "a\nb"])
    assert.throws(() => packagesToCheck([`packages/${name}/index.ts`], all), /package directories/u, name);
});

test("checks one package of each kind when the change could affect all of them", () => {
  for (const path of ["scripts/check.sh", "bun.lock", ".github/workflows/publish.yml", "shared/google-tools/a.ts"])
    assert.deepEqual(packagesToCheck([path], all, ["zoo", "zoo", "exa"]), [...samples, "zoo"]);
  assert.deepEqual(packagesToCheck(["packages/a/index.ts"], all, ["zoo"]), ["a"]);
});

test("puts every package in exactly one job, in at most eight jobs", () => {
  for (const count of [0, 1, 6, 7, 48, 49, 209, 1863]) {
    const names = Array.from({ length: count }, (_, at) => `p${at}`);
    const split = shards(names);
    assert.ok(split.length <= 8);
    assert.deepEqual(split.flat().sort(), [...names].sort());
    assert.ok(split.every((list) => list.length > 0));
  }
});
