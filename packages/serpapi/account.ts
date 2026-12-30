import { isRecord } from "./catalog.ts";

// The Account API echoes the API key back. It stays out of the result.
export const withoutKey = (account: unknown) => {
  if (!isRecord(account)) return account;
  const { api_key: _key, ...rest } = account;
  return rest;
};

// Executor takes only text as account info. Anything else is left out rather than failing the check.
export const shown = (value: unknown) => (typeof value === "string" && value.trim() !== "" && value.length <= 255 ? value : undefined);
