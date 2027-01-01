// The form's starting rate, from the same dated value the worker falls back to.
import { RATE_FALLBACK } from "../../lib/data/rate-fallback.ts";

export default {
  percent: Number((RATE_FALLBACK.thirtyYear * 100).toFixed(3)),
};
