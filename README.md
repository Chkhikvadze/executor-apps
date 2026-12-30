# Executor apps

The official app catalog for [Executor](https://executor.sh): ready-made apps that connect
Executor to third-party services. Each directory under `packages/` is one app, published as
`@executor.sh/<service>`, with its tools, sign-in methods and icon.

## Using these apps

You don't need this repo to use them. In Executor, open **Add app**, pick a service and sign in.
Executor's Add app page reads its catalog from this repo. Each app's `README.md` says what it
covers, how to get its API key or set up OAuth, and its known gaps.

To run your own copy of an app, or a modified one, deploy its directory with the Executor CLI:

```sh
executor apps create --name "Resend" --files packages/resend
```

This deploys to the Executor you signed in to last; pass `--host` to choose another.

## Layout

- `packages/<id>/`: one app. `index.ts` defines it with the `apps` SDK, `package.json` names it,
  `icon.ts` holds its icons and `README.md` documents it. OpenAPI apps add `openapi.ts`.
- `catalog/apps.json`: the apps the catalog lists, in display order, with their categories.
- `shared/google-tools/`: tool sources copied into the Google packages by
  `scripts/google-vendor.ts`.
- `scripts/`: authoring and publishing tools.

## Contributing an app

Start with Executor's [app authoring guide](https://executor.sh/docs/author-an-app).
[AUTHORING.md](AUTHORING.md) is this repo's contract for a package: choosing the interface, auth, required
files, icons and verification. Then:

```sh
bun install
scripts/check.sh <id>    # typecheck, compile the OpenAPI document, test-deploy to a throwaway Executor
```

The test deploy never touches an Executor you use. `scripts/deploy.sh` starts its own on loopback
with an empty home directory, so your saved sign-in is out of its reach, and deletes it afterwards.
It refuses to run while `EXECUTOR_HOST` is set. It needs the `executor` CLI, but no sign-in.

## Merging

Merging to `main` publishes to everyone, so `main` requires two results on the exact commit:

- `gate`: the pull request workflow. It builds the feed, runs the script tests, and checks and
  test-deploys every package the change touches. A package that fails the same way on `main`,
  such as one whose service is down, is reported but does not block.
- `review`: someone who did not write the change has reviewed it. A maintainer records it:

  ```sh
  scripts/review.sh <pull request> --commit <reviewed commit> --author <who> --reviewer <who>
  scripts/review.sh <pull request> --text-only    # only .md files changed
  ```

  Add `--checks-reviewed` when the change touches `.github/`, `scripts/` or the root manifests, once
  the reviewer has looked for a weakened check or a leaked token. Run it from an up-to-date `main`.
  A new push needs a new record. If only `main` moved, record the same reviewed commit again.

## Catalog feed

`bun scripts/feed.ts --out feed` builds the feed Executor's Add app page reads (`index.json`,
`apps/<id>.json`, `icons/<hash>.<ext>`). On every push to `main`, `.github/workflows/publish.yml`
builds it and `scripts/publish.ts` syncs it to the bucket served at `https://catalog.executor.sh`.
It uploads changed files first, then `index.json`, then deletes objects the new index no longer
names.

## Microsoft Graph slices

`packages/microsoft-teams/openapi.json` and `packages/excel/graph-excel.json` are generated from
Microsoft's Graph v1.0 OpenAPI document by `scripts/graph-slice.ts` (path filter, pruned
components, bounded schema depth so the hosted tool listing stays small). The script's header
has the regeneration commands; each file records its source commit in `info.x-executor-slice`.

## Committed vendor documents

Some vendors publish their OpenAPI document only where a live URL source cannot use it: an
undocumented docs-site asset (TomTom), a zip (Apple App Store Connect) or a docs page behind a bot
check (Lodgify v2). `scripts/vendor-openapi.ts <package>` downloads them, converts or unpacks them
to JSON, and records each source URL, its SHA-256 and the retrieval date in
`info.x-executor-source`. A rerun leaves a file untouched when its sources have not changed.

## License

[MIT](LICENSE)
