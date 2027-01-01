/**
 * One FRED series from the public CSV endpoint, as [YYYY-MM-DD, value] rows with
 * missing values dropped.
 *
 * Fetched with curl. In December 2026 FRED was closing or stalling Node's own
 * fetch (on Node 24 and 26) while curl and Python read the same URLs.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export async function fredSeries(id) {
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`;
  const { stdout } = await run(
    "curl",
    ["--silent", "--show-error", "--fail", "--max-time", "60", "--retry", "3", "--retry-all-errors", url],
    { maxBuffer: 32 * 1024 * 1024 }
  );
  const rows = stdout
    .trim()
    .split("\n")
    .slice(1)
    .map((line) => line.trim().split(","))
    .filter(([, v]) => v && v !== ".")
    .map(([date, v]) => [date, Number(v)]);
  if (!rows.length || rows.some(([, v]) => !Number.isFinite(v))) throw new Error(`FRED returned no usable rows for ${id}`);
  return rows;
}
