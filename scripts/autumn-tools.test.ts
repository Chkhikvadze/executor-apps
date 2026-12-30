// Installed Autumn apps read Autumn's API 2.5.0 document until it was taken down. Calls and
// permissions name tools, so every tool they had must keep its name on the current document.
import assert from "node:assert/strict";
import { test } from "node:test";
import { openapiToolNames } from "apps/openapi";
import { options } from "../packages/autumn/openapi.ts";

const published: Record<string, string> = {
  balancesBatchTrack: "batchTrack",
  balancesCheck: "check",
  balances: "createBalance deleteBalance finalizeLock listBalances updateBalance",
  balancesTrackTokens: "trackTokens",
  balancesTrack: "track",
  billing: "attach billingUpdate createSchedule import multiAttach multiUpdate openCustomerPortal previewAttach previewMultiAttach previewMultiUpdate previewUpdate setupPayment verify",
  customers: "advanceTestClock deleteCustomer getCustomer getOrCreateCustomer listCustomers listPurchases listSubscriptions updateCustomer",
  entities: "createEntity deleteEntity getEntity listEntities updateEntity",
  events: "aggregateEvents listEvents",
  features: "createFeature deleteFeature getFeature listFeatures updateFeature",
  invoices: "createInvoice finalizeInvoice insertInvoices issueCreditNote listInvoices listInvoiceTemplates payInvoice reissueInvoice updateInvoice voidInvoice",
  keys: "mintKey refreshKey revokeKey",
  licenses: "attachLicense listLicenseAssignments listLicenses releaseLicense",
  logs: "searchRequestLogs",
  plans: "createPlan deletePlan getPlan listPlans updatePlan",
  platform: "disconnectStripe getRevenueCatKeys getStripeConnection linkRevenueCat syncRevenueCat",
  referrals: "createReferralCode createReferralProgram deleteReferralProgram getReferralProgram listReferralPrograms redeemReferralCode updateReferralProgram",
  rewards: "createReward deleteReward getReward listRewards redeemRewardCode updateReward",
  sandboxes: "createSandbox deleteSandbox listSandboxes resetSandbox",
  webhooks: "createWebhook deleteWebhook getWebhook listWebhooks previewSyncWebhooks syncWebhooks updateWebhook",
};

test("every tool of the earlier Autumn document keeps its name", async () => {
  const { tools } = await openapiToolNames(options);
  const names = new Set(tools.map((tool) => tool.name));
  const expected = Object.entries(published).flatMap(([group, list]) => list.split(" ").map((name) => `${group}.${name}`));
  assert.equal(expected.length, 94);
  assert.deepEqual(expected.filter((name) => !names.has(name)), []);
});
