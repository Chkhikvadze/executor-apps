import assert from "node:assert/strict";
import { test } from "node:test";
import { shown, withoutKey } from "./account.ts";

test("the account result leaves the API key out", () => {
  const account = { account_id: "5f1abc", api_key: "account-key", account_email: "ada@example.com", plan_name: "Free Plan", searches_per_month: 250 };
  assert.deepEqual(withoutKey(account), { account_id: "5f1abc", account_email: "ada@example.com", plan_name: "Free Plan", searches_per_month: 250 });
  assert.doesNotMatch(JSON.stringify(withoutKey(account)), /account-key|api_key/);
});

test("an account answer that is not an object passes through", () => {
  assert.equal(withoutKey("text"), "text");
  assert.equal(withoutKey(null), null);
  assert.deepEqual(withoutKey(["a"]), ["a"]);
});

test("account info is text Executor takes, or is left out", () => {
  assert.equal(shown("5f1abc"), "5f1abc");
  assert.equal(shown("x".repeat(255)), "x".repeat(255));
  for (const value of [5, null, undefined, "", "   ", "x".repeat(256), { id: "5f1abc" }]) assert.equal(shown(value), undefined);
});
