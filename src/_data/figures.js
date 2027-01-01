// Figures the method page quotes, computed from the same data the panels use.
import { HISTORY_LATEST_MONTH, COUNTY_INCOME_YEAR } from "../../lib/data/history.ts";
import { payTrap } from "../../lib/where-it-works.ts";
import { findDrawdowns } from "../../lib/history.ts";
import { CA_COUNTIES } from "../../lib/data/ca-loan-limits.ts";
import { longMonth } from "../../lib/signals.ts";

const trap = payTrap();
const declines = CA_COUNTIES.map((county) => findDrawdowns(10, county).length);
const countiesWith = (n) => declines.filter((d) => d === n).length;

export default {
  recordEnds: longMonth(HISTORY_LATEST_MONTH),
  incomeYear: COUNTY_INCOME_YEAR,
  payVsMultiple: trap.payVsMultiple.toFixed(2),
  payVsPrice: trap.payVsPrice.toFixed(2),
  countiesWithOneDecline: countiesWith(1),
  countiesWithThreeDeclines: countiesWith(3),
};
