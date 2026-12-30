// Decides what a pull request has to check: the packages it changes, split over parallel jobs.
// Usage: node scripts/ci-plan.ts <base commit> <head commit>   (prints JSON for the workflow)
import { execFileSync } from "node:child_process";
import { existsSync, globSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * One package of each kind and every one a test in scripts/ imports, for a change that could affect
 * all. The packages with tests of their own are added to them.
 */
export const samples = [
  "apple-calendar",
  "autumn",
  "convex",
  "exa",
  "gmail",
  "resend",
  "twitter",
] as const;
const maxShards = 8;
const perShard = 6;

/** Files that decide how every package is checked or built, rather than what one package does. */
const shared = (path: string) =>
  path.startsWith("shared/") ||
  path.startsWith("scripts/") ||
  path.startsWith(".github/") ||
  ["package.json", "bun.lock", "tsconfig.json"].includes(path);

/** The packages to check, sorted. `exists` is false for a package the change deletes. */
export const packagesToCheck = (
  changed: ReadonlyArray<string>,
  exists: (name: string) => boolean,
  withTests: ReadonlyArray<string> = [],
): ReadonlyArray<string> => {
  const names = new Set<string>(changed.some(shared) ? [...samples, ...withTests] : []);
  for (const path of changed) {
    const name = /^packages\/([^/]+)\//u.exec(path)?.[1];
    if (name !== undefined) names.add(name);
  }
  const present = [...names].filter(exists).sort();
  // The workflow passes names to a shell, separated by spaces, so another name would go unchecked.
  const odd = present.filter((name) => !/^[a-z0-9][a-z0-9-]*$/u.test(name));
  if (odd.length > 0)
    throw new Error(`package directories need lowercase letters, digits and "-": ${JSON.stringify(odd)}`);
  return present;
};

/** Splits packages evenly over at most eight jobs. No package is ever left out. */
export const shards = (names: ReadonlyArray<string>): ReadonlyArray<ReadonlyArray<string>> => {
  const count = Math.min(maxShards, Math.ceil(names.length / perShard));
  return Array.from({ length: count }, (_, shard) => names.filter((_, at) => at % count === shard));
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [base, head] = process.argv.slice(2);
  if (base === undefined || head === undefined)
    throw new Error("Usage: node scripts/ci-plan.ts <base commit> <head commit>");
  // -z keeps names Git would otherwise quote; --no-renames lists both sides of a move.
  const changed = execFileSync("git", ["diff", "--name-only", "--no-renames", "-z", `${base}...${head}`], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\0")
    .filter((path) => path !== "");
  const packages = join(import.meta.dirname, "../packages");
  const names = packagesToCheck(
    changed,
    (name) => existsSync(join(packages, name)),
    globSync("*/**/*.test.ts", { cwd: packages }).map((path) => path.split("/")[0] ?? ""),
  );
  console.log(JSON.stringify(shards(names).map((list) => list.join(" "))));
}
