// With neither q nor limit, SerpApi's Locations API answers with its whole list, a 66 MB file, and
// it reads a q of spaces as none. So q must have text, and a limit is always sent.
export const locationsQuery = ({ q, limit }: { q: string; limit?: number }) => {
  if (q.trim() === "") throw new Error("q is blank. Pass one or more words of a place name, such as Austin.");
  // SerpApi changes a limit outside 1 to 10 without saying so.
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1 || limit > 10)) throw new Error("limit must be a whole number from 1 to 10.");
  return { q, limit: limit ?? 10 };
};
