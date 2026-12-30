export type ArchiveFilters = {
  engine?: string;
  range?: string;
  start?: string;
  end?: string;
  teamMember?: string;
  page?: number;
  params?: unknown;
};

export const ranges: readonly string[] = ["today", "yesterday", "last_7_days", "last_30_days", "this_month", "last_month"];

const isDay = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
};

const hasFilters = (params: unknown) => params !== undefined && params !== null && (typeof params !== "object" || Object.keys(params).length > 0);

// SerpApi's search list answers a filter it cannot read, such as an unknown range, a malformed date
// or one bound without the other, with its defaults and no error. Those mistakes are refused here instead.
export const archiveQuery = ({ engine, range, start, end, teamMember, page, params }: ArchiveFilters) => {
  if (hasFilters(params)) throw new Error("searchArchive.list takes no params. Pass its filters as inputs of their own: engine, range, start, end, teamMember and page.");
  if (range !== undefined && !ranges.includes(range)) throw new Error(`"${range}" is not a range. Use one of ${ranges.join(", ")}, or pass start and end.`);
  if ((start === undefined) !== (end === undefined)) throw new Error("Pass start and end together, or use range.");
  if (start !== undefined && end !== undefined) {
    if (range !== undefined) throw new Error("Pass either range, or start and end, not both.");
    for (const value of [start, end]) {
      if (!isDay(value)) throw new Error(`"${value}" is not a date. Use YYYY-MM-DD, such as 2026-11-30.`);
    }
    if (start > end) throw new Error("start must not be after end.");
  }
  if (page !== undefined && (!Number.isSafeInteger(page) || page < 0)) throw new Error("page must be a whole number, starting at 0.");
  if (engine?.trim() === "") throw new Error("engine must not be blank. Leave it out to list searches on every engine.");
  if (teamMember?.trim() === "") throw new Error("teamMember must not be blank. Leave it out to list every team member's searches.");
  return { engine: engine?.trim().toLowerCase(), range, start, end, team_member: teamMember?.trim().toLowerCase(), page };
};

// A search ID is 24 hexadecimal characters. Any other text would ask SerpApi for some other path
// under /searches/, so it never goes into the URL.
export const archivePath = (searchId: string) => {
  const id = searchId.trim();
  if (!/^[0-9a-f]{24}$/i.test(id)) {
    throw new Error(`"${searchId}" is not a search ID. Pass search_metadata.id from a result: 24 letters and digits, such as 6564f0e6fdbbf0d6ec5c2b3c.`);
  }
  return `/searches/${id}.json`;
};
