/**
 * GENERATED FILE. Do not hand-edit. Run `npm run data:insurance`.
 *
 * California FAIR Plan owner-occupied single-family residential policies and
 * written premium by county, as of 2026-09-30, aggregated from the FAIR Plan's own
 * per-ZIP quarterly reports at https://www.cfpnet.com/key-statistics-data/
 *
 * `detachedUnits` is the Department of Finance E-5 count of single detached
 * housing units in the county as of 2026-01-01, so `share` compares detached
 * houses with detached houses.
 *
 * THIS IS NOT THE PRICE OF A NORMAL POLICY. The FAIR Plan is the insurer of
 * last resort: fire-only cover, usually needing a separate DIC policy on top
 * for everything else a homeowners policy does. It is what you pay when the
 * admitted market will not write you, which is why the share matters as much
 * as the premium.
 */

import type { CaCounty } from "./ca-loan-limits.ts";

export interface FairPlanCounty {
  /** Owner-occupied single-family policies in force. */
  policies: number;
  /** Mean annual written premium per policy, dollars. */
  averagePremium: number;
  /** Mean premium in the county's high-wildfire-risk ZIP codes, null if it has none. */
  highRiskPremium: number | null;
  /** Single detached housing units in the county. */
  detachedUnits: number;
  /** Policies divided by detached units. */
  share: number;
}

export const FAIR_PLAN_AS_OF = "2026-09-30";
export const FAIR_PLAN_UNITS_AS_OF = "2026-01-01";
/** Mean owner-occupied single-family FAIR Plan premium across the state. */
export const FAIR_PLAN_STATEWIDE_AVERAGE = 3002;

export const FAIR_PLAN_BY_COUNTY: Record<CaCounty, FairPlanCounty> = {
  Alameda: { policies: 9333, averagePremium: 3664, highRiskPremium: 5502, detachedUnits: 328705, share: 0.02839 },
  Alpine: { policies: 173, averagePremium: 5108, highRiskPremium: 5082, detachedUnits: 947, share: 0.18268 },
  Amador: { policies: 5298, averagePremium: 3729, highRiskPremium: 3825, detachedUnits: 15881, share: 0.33361 },
  Butte: { policies: 7737, averagePremium: 3226, highRiskPremium: 3447, detachedUnits: 58757, share: 0.13168 },
  Calaveras: { policies: 9193, averagePremium: 3686, highRiskPremium: 3683, detachedUnits: 24385, share: 0.37699 },
  Colusa: { policies: 57, averagePremium: 2937, highRiskPremium: 3967, detachedUnits: 6181, share: 0.00922 },
  "Contra Costa": { policies: 11195, averagePremium: 4177, highRiskPremium: 5663, detachedUnits: 289974, share: 0.03861 },
  "Del Norte": { policies: 557, averagePremium: 1404, highRiskPremium: 2143, detachedUnits: 7020, share: 0.07934 },
  "El Dorado": { policies: 23985, averagePremium: 4079, highRiskPremium: 4257, detachedUnits: 79186, share: 0.30289 },
  Fresno: { policies: 4653, averagePremium: 3860, highRiskPremium: 4653, detachedUnits: 242940, share: 0.01915 },
  Glenn: { policies: 47, averagePremium: 2298, highRiskPremium: 6972, detachedUnits: 7911, share: 0.00594 },
  Humboldt: { policies: 2565, averagePremium: 2013, highRiskPremium: 2443, detachedUnits: 42636, share: 0.06016 },
  Imperial: { policies: 469, averagePremium: 676, highRiskPremium: null, detachedUnits: 36938, share: 0.0127 },
  Inyo: { policies: 247, averagePremium: 2940, highRiskPremium: 5421, detachedUnits: 5718, share: 0.0432 },
  Kern: { policies: 8861, averagePremium: 2309, highRiskPremium: 3187, detachedUnits: 229091, share: 0.03868 },
  Kings: { policies: 94, averagePremium: 852, highRiskPremium: null, detachedUnits: 35658, share: 0.00264 },
  Lake: { policies: 4957, averagePremium: 3134, highRiskPremium: 3581, detachedUnits: 23617, share: 0.20989 },
  Lassen: { policies: 916, averagePremium: 3368, highRiskPremium: 3829, detachedUnits: 8803, share: 0.10406 },
  "Los Angeles": { policies: 109553, averagePremium: 2352, highRiskPremium: 4766, detachedUnits: 1773398, share: 0.06178 },
  Madera: { policies: 4494, averagePremium: 4132, highRiskPremium: 4232, detachedUnits: 44465, share: 0.10107 },
  Marin: { policies: 3725, averagePremium: 3599, highRiskPremium: 5512, detachedUnits: 68523, share: 0.05436 },
  Mariposa: { policies: 2840, averagePremium: 4203, highRiskPremium: 4276, detachedUnits: 6602, share: 0.43017 },
  Mendocino: { policies: 3718, averagePremium: 3607, highRiskPremium: 3675, detachedUnits: 29400, share: 0.12646 },
  Merced: { policies: 204, averagePremium: 1181, highRiskPremium: 1238, detachedUnits: 69171, share: 0.00295 },
  Modoc: { policies: 244, averagePremium: 1991, highRiskPremium: 3017, detachedUnits: 3604, share: 0.0677 },
  Mono: { policies: 1123, averagePremium: 3613, highRiskPremium: 4170, detachedUnits: 5310, share: 0.21149 },
  Monterey: { policies: 4146, averagePremium: 4866, highRiskPremium: 5198, detachedUnits: 93419, share: 0.04438 },
  Napa: { policies: 2104, averagePremium: 7760, highRiskPremium: 7649, detachedUnits: 38018, share: 0.05534 },
  Nevada: { policies: 19783, averagePremium: 4280, highRiskPremium: 4501, detachedUnits: 45385, share: 0.43589 },
  Orange: { policies: 19356, averagePremium: 2103, highRiskPremium: 3292, detachedUnits: 577382, share: 0.03352 },
  Placer: { policies: 15820, averagePremium: 4210, highRiskPremium: 4376, detachedUnits: 151233, share: 0.10461 },
  Plumas: { policies: 3428, averagePremium: 3945, highRiskPremium: 4147, detachedUnits: 11701, share: 0.29297 },
  Riverside: { policies: 55092, averagePremium: 1770, highRiskPremium: 2852, detachedUnits: 624421, share: 0.08823 },
  Sacramento: { policies: 1181, averagePremium: 1674, highRiskPremium: 4596, detachedUnits: 403270, share: 0.00293 },
  "San Benito": { policies: 298, averagePremium: 4614, highRiskPremium: 7898, detachedUnits: 17831, share: 0.01671 },
  "San Bernardino": { policies: 57280, averagePremium: 2254, highRiskPremium: 2997, detachedUnits: 541634, share: 0.10575 },
  "San Diego": { policies: 49030, averagePremium: 2996, highRiskPremium: 3942, detachedUnits: 640159, share: 0.07659 },
  "San Francisco": { policies: 1207, averagePremium: 1194, highRiskPremium: null, detachedUnits: 66283, share: 0.01821 },
  "San Joaquin": { policies: 624, averagePremium: 1263, highRiskPremium: 6106, detachedUnits: 201774, share: 0.00309 },
  "San Luis Obispo": { policies: 3454, averagePremium: 4170, highRiskPremium: 5577, detachedUnits: 86788, share: 0.0398 },
  "San Mateo": { policies: 2931, averagePremium: 3240, highRiskPremium: 6058, detachedUnits: 159371, share: 0.01839 },
  "Santa Barbara": { policies: 5145, averagePremium: 6198, highRiskPremium: 7665, detachedUnits: 93281, share: 0.05516 },
  "Santa Clara": { policies: 4928, averagePremium: 4155, highRiskPremium: 7031, detachedUnits: 362057, share: 0.01361 },
  "Santa Cruz": { policies: 10642, averagePremium: 5130, highRiskPremium: 5415, detachedUnits: 67956, share: 0.1566 },
  Shasta: { policies: 5822, averagePremium: 3195, highRiskPremium: 3391, detachedUnits: 56507, share: 0.10303 },
  Sierra: { policies: 463, averagePremium: 3549, highRiskPremium: 3528, detachedUnits: 1929, share: 0.24002 },
  Siskiyou: { policies: 2637, averagePremium: 2864, highRiskPremium: 3178, detachedUnits: 16068, share: 0.16412 },
  Solano: { policies: 1035, averagePremium: 3469, highRiskPremium: 6628, detachedUnits: 121499, share: 0.00852 },
  Sonoma: { policies: 6550, averagePremium: 5213, highRiskPremium: 5587, detachedUnits: 140947, share: 0.04647 },
  Stanislaus: { policies: 441, averagePremium: 1397, highRiskPremium: 4029, detachedUnits: 141256, share: 0.00312 },
  Sutter: { policies: 73, averagePremium: 1422, highRiskPremium: null, detachedUnits: 25204, share: 0.0029 },
  Tehama: { policies: 1560, averagePremium: 3187, highRiskPremium: 3535, detachedUnits: 17871, share: 0.08729 },
  Trinity: { policies: 1174, averagePremium: 3512, highRiskPremium: 3597, detachedUnits: 5382, share: 0.21813 },
  Tulare: { policies: 2273, averagePremium: 2687, highRiskPremium: 3179, detachedUnits: 121850, share: 0.01865 },
  Tuolumne: { policies: 11795, averagePremium: 3216, highRiskPremium: 3269, detachedUnits: 25279, share: 0.46659 },
  Ventura: { policies: 12514, averagePremium: 3472, highRiskPremium: 4848, detachedUnits: 189693, share: 0.06597 },
  Yolo: { policies: 176, averagePremium: 3662, highRiskPremium: 6665, detachedUnits: 51003, share: 0.00345 },
  Yuba: { policies: 1212, averagePremium: 3802, highRiskPremium: 3877, detachedUnits: 23914, share: 0.05068 },
};
