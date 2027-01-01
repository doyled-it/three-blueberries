// Figures the method page quotes, computed from the same data the panels use.
import { HISTORY_LATEST_MONTH, COUNTY_INCOME_YEAR } from "../../lib/data/history.ts";
import { payTrap } from "../../lib/where-it-works.ts";
import { longMonth } from "../../lib/signals.ts";

const trap = payTrap();

export default {
  recordEnds: longMonth(HISTORY_LATEST_MONTH),
  incomeYear: COUNTY_INCOME_YEAR,
  payVsMultiple: trap.payVsMultiple.toFixed(2),
  payVsPrice: trap.payVsPrice.toFixed(2),
};
