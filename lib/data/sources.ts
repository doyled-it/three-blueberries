/**
 * The citation registry.
 *
 * Every number this app shows you traces back to an entry here. If a figure
 * can't cite something, it doesn't ship, and if a figure is an estimate rather
 * than a published rule, it says so in `kind` and the UI labels it that way.
 *
 * This is the whole point of the project: mortgage calculators hand you a
 * number and hide the assumptions. We show the assumptions.
 */

export type SourceKind =
  /** Written into law or regulation. Not a matter of opinion. */
  | "statutory"
  /** Published by the agency/GSE that sets it. Exact, but can change. */
  | "published"
  /** A real observed market average. Directionally right, varies by deal. */
  | "survey"
  /** Our own reasonable default. Explicitly a guess until you override it. */
  | "estimate";

export interface Source {
  id: string;
  title: string;
  publisher: string;
  url: string;
  /**
   * When the underlying figure was published. Where the page carries no publication
   * date, the day we last read the page (a date shown as 2026-12-31 with no other
   * date in the entry means that).
   */
  asOf: string;
  /** When the figure takes effect, for a source that changes on a date. YYYY-MM-DD. */
  effective?: string;
  kind: SourceKind;
  /** Anything a reader needs to know to not be misled by this source. */
  caveat?: string;
}

export const SOURCES = {
  "fhfa-limits-2026": {
    id: "fhfa-limits-2026",
    title: "2026 Conforming Loan Limit Values, full county list",
    publisher: "Federal Housing Finance Agency",
    url: "https://www.fhfa.gov/data/conforming-loan-limit",
    // The news release is dated 25 November 2025.
    asOf: "2025-11-25",
    effective: "2026-01-01",
    kind: "published",
    caveat:
      "In force from 1 January 2026 until 31 December 2026. FHFA's FAQ says the new limit takes effect on January 1 of the year after the announcement. The full county list is FullCountyLoanLimitList2026_HERA-BASED_FINAL_FLAT.csv on the page linked here.",
  },

  "fhfa-limits-2027": {
    id: "fhfa-limits-2027",
    title: "2027 Conforming Loan Limit Values, full county list",
    publisher: "Federal Housing Finance Agency",
    url: "https://www.fhfa.gov/data/conforming-loan-limit",
    // The news release is dated 24 November 2026.
    asOf: "2026-11-24",
    effective: "2027-01-01",
    kind: "published",
    caveat:
      "Announced 24 November 2026: $855,400 baseline and $1,283,100 ceiling for one-unit properties. FHFA's FAQ says the new limit takes effect on January 1 of the following year. The full county list is FullCountyLoanLimitList2027_HERA-BASED_FINAL_FLAT.csv on the page linked here. The page shows these from 1 January 2027, by the visitor's own date.",
  },

  "freddie-pmms": {
    id: "freddie-pmms",
    title: "30-Year Fixed Rate Mortgage Average in the United States (MORTGAGE30US)",
    publisher: "Freddie Mac Primary Mortgage Market Survey, via FRED",
    url: "https://fred.stlouisfed.org/series/MORTGAGE30US",
    asOf: "weekly",
    kind: "survey",
    caveat:
      "A national weekly average for a well-qualified borrower with 20% down. Your actual quoted rate depends on credit, LTV, loan type, points paid, and the lender. Treat it as the middle of a range, not a promise.",
  },

  "hud-ml-2023-05": {
    id: "hud-ml-2023-05",
    title: "Mortgagee Letter 2023-05: Reduction of Annual Mortgage Insurance Premium Rates",
    publisher: "U.S. Department of Housing and Urban Development",
    url: "https://www.hud.gov/sites/dfiles/OCHCO/documents/2023-05hsgml.pdf",
    // The letter is dated 22 February 2023 and takes effect 20 March 2023.
    asOf: "2023-02-22",
    effective: "2023-03-20",
    kind: "published",
    caveat:
      "The rate table is still in force. The letter's summary calls the loan-size threshold the national conforming loan limit, but its table prints $726,200, and so does the current handbook. This page uses $726,200.",
  },

  "hud-4000-1-appendix-1": {
    id: "hud-4000-1-appendix-1",
    title: "Single Family Housing Policy Handbook 4000.1, Appendix 1.0: Mortgage Insurance Premiums",
    publisher: "U.S. Department of Housing and Urban Development",
    url: "https://www.hud.gov/hud-partners/single-family-handbook-4000-1",
    asOf: "2026-08-12",
    kind: "published",
  },

  "cfr-24-203-284": {
    id: "cfr-24-203-284",
    title: "24 CFR 203.284: Calculation of up-front and annual mortgage insurance premiums",
    publisher: "Electronic Code of Federal Regulations",
    url: "https://www.ecfr.gov/current/title-24/section-203.284",
    asOf: "2026-12-28",
    kind: "published",
    caveat:
      "The annual premium is figured on the balance without the financed upfront premium. It is recalculated each year on a lower average balance, which this page does not model.",
  },

  "hud-ml-2025-23": {
    id: "hud-ml-2025-23",
    title: "Mortgagee Letter 2025-23: 2026 Nationwide Forward Mortgage Limits",
    publisher: "U.S. Department of Housing and Urban Development",
    url: "https://www.hud.gov/sites/dfiles/hudclips/documents/2025-23hsgml.pdf",
    asOf: "2025-12-11",
    effective: "2026-01-01",
    kind: "published",
    caveat:
      "Sets the 2026 national floor ($541,287, being 65% of the conforming baseline) and ceiling ($1,249,125, being 150% of it) for a one-unit property. The letter says it is effective for case numbers assigned on or after January 1, 2026. The per-county figures come from the CHUMS master file below.",
  },

  "hud-fha-limits-2027": {
    id: "hud-fha-limits-2027",
    title: "HUD's Federal Housing Administration Announces 2027 Loan Limits (press release 26-103)",
    publisher: "U.S. Department of Housing and Urban Development",
    url: "https://www.hud.gov/news/hud-no-26-103",
    asOf: "2026-12-04",
    effective: "2027-01-01",
    kind: "published",
    caveat:
      "Sets the 2027 one-unit floor ($556,010) and ceiling ($1,283,100). HUD says the new limits are effective for FHA case numbers assigned on or after January 1, 2027, so a loan whose case number was assigned in 2026 is tested against the 2026 limits. This is HUD's announcement; no numbered 2027 Mortgagee Letter was found.",
  },

  "hud-chums-fha-limits": {
    id: "hud-chums-fha-limits",
    title: "CY2026 and CY2027 FHA Forward Mortgage Limits (CHUMS master files)",
    publisher: "U.S. Department of Housing and Urban Development",
    url: "https://apps.hud.gov/pub/chums/file_layouts.html",
    // The date HUD announced the newest year in the file pair.
    asOf: "2026-12-04",
    effective: "2027-01-01",
    kind: "published",
    caveat:
      "One file per year: cy2026-forward-limits.txt and cy2027-forward-limits.txt on apps.hud.gov/pub/chums. FHA's county limits are a DIFFERENT table from FHFA's conforming limits and are frequently much lower: in 2026 Stanislaus was $832,750 conforming and $545,100 FHA. Both are 115% of the area median sale price capped at 150% of the conforming baseline, but FHFA floors at the baseline while FHA floors at 65% of it. A loan can clear conforming and fail FHA.",
  },

  "va-funding-fee": {
    id: "va-funding-fee",
    title: "VA funding fee and loan closing costs",
    publisher: "U.S. Department of Veterans Affairs",
    url: "https://www.va.gov/housing-assistance/home-loans/funding-fee-and-closing-costs/",
    asOf: "2026-12-31",
    kind: "statutory",
  },

  "va-residual-income": {
    id: "va-residual-income",
    title: "38 CFR 36.4340(e): VA residual income by region and family size",
    publisher: "Code of Federal Regulations",
    url: "https://www.ecfr.gov/current/title-38/chapter-I/part-36/subpart-B/section-36.4340",
    asOf: "2026-12-31",
    kind: "statutory",
    caveat:
      "California is in the West region. The minimums depend on family size and on whether the loan is under $80,000, " +
      "and the addition for each member past five stops at a family of seven. The regulation lowers the figure by at least 5% " +
      "for some active-duty and retired borrowers who will use a nearby military base, which this page does not apply.",
  },

  "fannie-b3-6-02": {
    id: "fannie-b3-6-02",
    title: "Selling Guide B3-6-02: Debt-to-Income Ratios",
    publisher: "Fannie Mae",
    url: "https://selling-guide.fanniemae.com/sel/b3-6-02/debt-income-ratios",
    asOf: "2026-12-31",
    kind: "published",
    caveat:
      "50% is the ceiling for loans run through Desktop Underwriter. Manually underwritten loans cap at 36%, or 45% with reserves and a strong credit profile. Hitting the ceiling is not the same as being comfortable.",
  },

  "hud-4000-1-dti": {
    id: "hud-4000-1-dti",
    title: "Single Family Housing Policy Handbook 4000.1, II.A.5: Qualifying Ratios",
    publisher: "U.S. Department of Housing and Urban Development",
    url: "https://www.hud.gov/hud-partners/single-family-handbook-4000-1",
    asOf: "2026-12-31",
    kind: "published",
    caveat:
      "Read in the handbook PDF linked from this page (last revised 8/12/2026 in the copy we read): for manually underwritten loans the base maximum ratios are 31/43, rising to 37/47 or 40/50 with documented compensating factors. Loans approved through the TOTAL Mortgage Scorecard can go higher. We did not find the 56.99% figure in the handbook text; it is widely quoted by lenders and we treat it as an estimate. FHA's ratios come from HUD, not from Fannie Mae's Selling Guide, which does not cover FHA loans at all.",
  },

  "jumbo-lender-overlays": {
    id: "jumbo-lender-overlays",
    title: "Jumbo debt-to-income ceilings, compiled from lender guidelines",
    publisher: "Compiled from published non-agency lender guidelines",
    url: "https://www.ecfr.gov/current/title-12/chapter-X/part-1026/subpart-E/section-1026.43",
    asOf: "2026-12-31",
    kind: "estimate",
    caveat:
      "Jumbo loans are non-agency: Fannie Mae does not buy them and publishes no ratio for them. Each lender sets its own ceiling. 43% was Regulation Z's general Qualified Mortgage limit until a price-based test replaced it in 2021, and lenders still commonly use it. 6-12 months of reserves is typical, but there is no single published number and this one is an estimate.",
  },

  "prop-13": {
    id: "prop-13",
    title: "Proposition 13 (California Constitution, Article XIII A)",
    publisher: "California State Board of Equalization",
    // BOE Publication 29, California Property Tax: An Overview (March 2025), pages on Article XIII A.
    url: "https://www.boe.ca.gov/proptaxes/pdf/pub29.pdf",
    asOf: "1978-06-06",
    kind: "statutory",
    caveat:
      "Sets the 1% base rate and caps annual growth in assessed value at the lesser of inflation and 2% (BOE Publication 29 says increases are limited to no more than 2 percent, tied to inflation). It does NOT cap the voter-approved bonds and direct assessments stacked on top, which is why nobody actually pays 1%.",
  },

  "ca-homeowners-exemption": {
    id: "ca-homeowners-exemption",
    title: "Homeowners' Exemption",
    publisher: "California State Board of Equalization",
    url: "https://www.boe.ca.gov/proptaxes/homeowners_exemption.htm",
    asOf: "2026-12-31",
    kind: "statutory",
    caveat:
      "$7,000 off assessed value for an owner-occupied home. You must file for it. It is worth about $70-80/year.",
  },

  "ca-supplemental-tax": {
    id: "ca-supplemental-tax",
    title: "Supplemental Assessments",
    publisher: "California State Board of Equalization",
    // BOE Publication 29 (March 2025), section on supplemental assessments. The old FAQ page is gone.
    url: "https://www.boe.ca.gov/proptaxes/pdf/pub29.pdf",
    asOf: "2025-03-01",
    kind: "statutory",
    caveat:
      "The bill nobody warns you about. When you buy, the county reassesses to your purchase price and bills you the difference from the seller's old assessment, prorated. Your lender's impound account does not cover it. It arrives months after closing as a bill you pay out of pocket.",
  },

  "ca-county-tax-rates": {
    id: "ca-county-tax-rates",
    title: "County effective property tax rates, California",
    publisher: "Our own typical values, informed by the BOE overview; not checked against each county tax roll",
    // The BOE property tax index page returned an error when we checked, so this cites the BOE overview that states the 1% base and the voter-approved add-ons.
    url: "https://www.boe.ca.gov/proptaxes/pdf/pub29.pdf",
    asOf: "2025-03-01",
    kind: "estimate",
    caveat:
      "The 1% base is statutory and exact. The add-on is a county-level typical value; your actual rate depends on your specific tax rate area (TRA) and can swing meaningfully within one county. Check your county assessor's parcel lookup for the real number before you trust a payment.",
  },

  "mello-roos": {
    id: "mello-roos",
    title: "Mello-Roos Community Facilities Districts",
    publisher: "California State Treasurer / county auditor-controllers",
    url: "https://www.treasurer.ca.gov/cdiac/",
    asOf: "2026-12-31",
    kind: "estimate",
    caveat:
      "A special tax on top of property tax, levied by a Community Facilities District under the Mello-Roos Act of 1982 and set parcel by parcel. Amounts differ widely. Get the figure from the title report or the county tax bill.",
  },

  "pmi-rate-bands": {
    id: "pmi-rate-bands",
    title: "Representative private mortgage insurance rate bands by LTV and credit score",
    publisher: "Compiled from mortgage insurer rate cards; range cross-checked against Urban Institute",
    url: "https://www.urban.org/policy-centers/housing-finance-policy-center",
    asOf: "2026-12-31",
    kind: "estimate",
    caveat:
      "PMI is priced by the individual insurer your lender uses, and the card is not public. The table runs 0.19% to 1.85%, wider than the 0.46%-1.50% band the Urban Institute reports as typical, because both tails (a 760+ borrower just under 20% down, and a sub-640 borrower at 97% LTV) sit outside it. Right to within roughly a tenth of a point, but only a real quote is real.",
  },

  "pmi-cancellation": {
    id: "pmi-cancellation",
    title: "Homeowners Protection Act of 1998 (PMI cancellation and automatic termination)",
    publisher: "U.S. Congress / Consumer Financial Protection Bureau",
    url: "https://www.consumerfinance.gov/ask-cfpb/when-can-i-remove-private-mortgage-insurance-pmi-from-my-loan-en-202/",
    asOf: "1999-07-29",
    kind: "statutory",
    caveat:
      "Automatic termination at 78% LTV of ORIGINAL value, on the amortization schedule, not on what your house is worth now. You can request cancellation at 80%. Neither applies to FHA loans.",
  },

  "ca-insurance-market": {
    id: "ca-insurance-market",
    title: "California homeowners insurance cost and availability, 2026",
    publisher: "Market surveys; California Department of Insurance / California FAIR Plan",
    url: "https://www.insurance.ca.gov/",
    asOf: "2026-12-31",
    kind: "survey",
    caveat:
      "California's market is in crisis. A standard HO-3 in a non-wildfire ZIP runs roughly $1,400-$2,400/year, but a brush-adjacent property can quote $5,000-$25,000+, and FAIR Plan policies average around $3,000-$3,200 with high-risk ZIPs far above that. This is the single most volatile line in your payment. Get a real quote before you write an offer.",
  },

  "ca-closing-costs": {
    id: "ca-closing-costs",
    title: "Buyer closing costs in California",
    publisher: "Market surveys of escrow, title, and lender fees",
    url: "https://www.consumerfinance.gov/owning-a-home/loan-estimate/",
    asOf: "2026-12-31",
    kind: "estimate",
    caveat:
      "We assume 2.5% of price. Roughly 2% to 5% is a common range, but we have no primary source for it, which is why this is labelled an estimate. Who pays which fee varies by county and by negotiation. Your Loan Estimate is the number that counts.",
  },

  "maintenance-reserve": {
    id: "maintenance-reserve",
    title: "Annual home maintenance reserve, 1% of value rule of thumb",
    publisher: "Common financial-planning guidance",
    url: "https://www.consumerfinance.gov/owning-a-home/",
    asOf: "2026-12-31",
    kind: "estimate",
    caveat:
      "No lender counts this and many calculators leave it out, but the roof still ages. 1%/year is the usual rule; older homes run higher, newer builds lower in early years. We show it separately so it never gets confused with what you're required to pay.",
  },

  "irs-rev-proc-2025-32": {
    id: "irs-rev-proc-2025-32",
    title: "Rev. Proc. 2025-32: 2026 inflation-adjusted amounts, standard deduction",
    publisher: "Internal Revenue Service",
    url: "https://www.irs.gov/pub/irs-drop/rp-25-32.pdf",
    asOf: "2025-10-09",
    kind: "published",
    caveat:
      "$16,100 single, $32,200 married filing jointly for 2026. This is the floor itemising has to clear, so a household with two incomes needs twice as much deductible interest before the mortgage deduction is worth anything at all.",
  },

  "irs-rev-proc-2026-35": {
    id: "irs-rev-proc-2026-35",
    title: "Rev. Proc. 2026-35: 2027 inflation-adjusted amounts, tax brackets and standard deduction",
    publisher: "Internal Revenue Service",
    url: "https://www.irs.gov/pub/irs-drop/rp-26-35.pdf",
    asOf: "2026-11-05",
    effective: "2027-01-01",
    kind: "published",
    caveat:
      "Section 3.01 brackets and section 3.15 standard deduction for 2027: $16,600 single, $33,200 married filing jointly. The site switches from the 2026 tables to these on 1 January 2027, the same switch the loan limits use. The date is the PDF's creation date; the document prints none.",
  },

  "irs-rev-proc-2025-32-brackets": {
    id: "irs-rev-proc-2025-32-brackets",
    title: "Rev. Proc. 2025-32 section 4.01: 2026 federal income tax brackets",
    publisher: "Internal Revenue Service",
    url: "https://www.irs.gov/pub/irs-drop/rp-25-32.pdf",
    asOf: "2025-10-17",
    effective: "2026-01-01",
    kind: "published",
    caveat:
      "Single and married filing jointly rate tables for tax year 2026. The date is the PDF's creation date; the document prints none.",
  },

  "ftb-2026-rate-schedules": {
    id: "ftb-2026-rate-schedules",
    title: "2026 California Tax Rate Schedules X and Y",
    publisher: "California Franchise Tax Board",
    url: "https://www.ftb.ca.gov/forms/2026/2026-540-tax-rate-schedules.pdf",
    asOf: "2026-12-31",
    effective: "2026-01-01",
    kind: "published",
    caveat:
      "The newest California schedule the FTB has published, used for every purchase date. The page prints no publication date, so asOf is the day we read it. The 1% tax on taxable income over $1,000,000 is added on top of these schedules (see ftb-540-es-instructions).",
  },

  "ftb-tax-news-2026-10": {
    id: "ftb-tax-news-2026-10",
    title: "FTB Tax News, October 2026: 2026 inflation adjustments, standard deduction",
    publisher: "California Franchise Tax Board",
    url: "https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html",
    asOf: "2026-10-01",
    effective: "2026-01-01",
    kind: "published",
    caveat:
      "$5,900 single and $11,800 married filing jointly for 2026, up from $5,706 and $11,412 (a 3.4% California CPI adjustment). The same notice says the full 2026 tables and exemption amounts would appear on FTB's site in late December. It does not give the itemised-deduction limitation thresholds.",
  },

  "ftb-2025-schedule-ca-instructions": {
    id: "ftb-2025-schedule-ca-instructions",
    title: "2025 Form 540 booklet, Schedule CA (540) instructions line 29: California itemised deduction limitation",
    publisher: "California Franchise Tax Board",
    url: "https://www.ftb.ca.gov/forms/2025/2025-540-booklet.pdf",
    asOf: "2026-12-31",
    effective: "2025-01-01",
    kind: "published",
    caveat:
      "Revenue and Taxation Code 17077. Above $252,203 of AGI single or $504,411 joint (2025), itemised deductions are cut by the lesser of 80% of them or 6% of the AGI over the threshold. FTB had not printed the 2026 thresholds when we looked (the 2026 Form 540-ES instructions still carry 2025 amounts, and no 2026 booklet is online), so the 2025 figures are used unindexed and labelled 2025.",
  },

  "ftb-540-es-instructions": {
    id: "ftb-540-es-instructions",
    title: "Form 540-ES instructions: Behavioral Health Services Tax worksheet",
    publisher: "California Franchise Tax Board",
    url: "https://www.ftb.ca.gov/forms/2026/2026-540-es-instructions.pdf",
    asOf: "2026-12-31",
    kind: "published",
    caveat:
      "Revenue and Taxation Code 17043: 1% of California taxable income over $1,000,000 (the worksheet's line B). The booklet is headed Form 540-ES Instructions 2025 and prints the 2026 estimated tax worksheet.",
  },

  "irc-68-itemized-limit": {
    id: "irc-68-itemized-limit",
    title: "26 U.S.C. 68: overall limitation on itemized deductions, as amended by Public Law 119-21 sec. 70111(a)",
    publisher: "U.S. Code, via Cornell Legal Information Institute",
    url: "https://www.law.cornell.edu/uscode/text/26/68",
    asOf: "2025-07-04",
    kind: "statutory",
    caveat:
      "From tax years beginning after 2025, itemised deductions are reduced by 2/37 of the lesser of those deductions or the taxable income (before this section, plus the deductions) above where the 37% bracket begins. The statute has no dollar threshold of its own.",
  },

  "ftb-pub-1001-2025": {
    id: "ftb-pub-1001-2025",
    title: "FTB Publication 1001 (2025): where California differs from federal law",
    publisher: "California Franchise Tax Board",
    url: "https://www.ftb.ca.gov/forms/2025/2025-1001-publication.pdf",
    asOf: "2026-12-31",
    effective: "2025-01-01",
    kind: "published",
    caveat:
      "California does not allow a deduction for state income tax, has not adopted the federal SALT cap, and keeps the $1,000,000 acquisition-debt limit instead of the federal $750,000. The 2026 edition was not online when we read it.",
  },

  "obbba-salt-cap": {
    id: "obbba-salt-cap",
    title: "26 U.S.C. 164(b)(7): state and local tax deduction cap, as amended by Public Law 119-21 sec. 70120",
    publisher: "U.S. Code, via Cornell Legal Information Institute",
    url: "https://www.law.cornell.edu/uscode/text/26/164",
    asOf: "2025-07-04",
    kind: "statutory",
    caveat:
      "$40,000 for 2025 rising 1% a year, so $40,400 in 2026, and it reverts to $10,000 after 2029. Above $505,000 of modified AGI the raise is clawed back at 30 cents on the dollar down to a $10,000 floor, which two California salaries reach without feeling wealthy.",
  },

  "fair-plan-county": {
    id: "fair-plan-county",
    title: "Residential policy count and written premium by ZIP code, category and wildfire risk score",
    publisher: "California FAIR Plan Association",
    url: "https://www.cfpnet.com/key-statistics-data/",
    asOf: "2026-09-30",
    kind: "published",
    caveat:
      "The insurer of last resort's own book, published quarterly, so it is exact rather than surveyed. It is NOT the price of a normal policy: FAIR Plan cover is fire-only and usually needs a separate DIC policy on top for everything a homeowners policy otherwise does, so the real cost of ending up here is higher than the premium alone. Aggregated to counties from 1,662 ZIP rows, plus two Yuba County ZIP codes that the September 2026 policy report counts in its total but does not print; the parse is reconciled against the totals printed in the source.",
  },

  "dof-e5": {
    id: "dof-e5",
    title: "E-5 Population and Housing Estimates for Cities, Counties and the State, 2020-2026",
    publisher: "California Department of Finance, Demographic Research Unit",
    url: "https://dof.ca.gov/forecasting/demographics/estimates/e-5-population-and-housing-estimates-for-cities-counties-and-the-state-2020-2026/",
    asOf: "2026-12-31",
    kind: "published",
    caveat:
      "Used only as the denominator for FAIR Plan penetration: single detached housing units per county, so detached houses are compared with detached houses. It counts units, not households, so a county with many vacant or seasonal homes reads slightly low.",
  },

  "ab-1482-cpi": {
    id: "ab-1482-cpi",
    title: "Tenant Protection Act (AB 1482) rent cap, regional CPI for August 2026 through July 2027",
    publisher: "California Civil Code 1947.12, on BLS and DIR cost-of-living indexes",
    url: "https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CIV&sectionNum=1947.12",
    asOf: "2026-08-01",
    kind: "statutory",
    caveat:
      "The formula is statutory; the CPI component is not one number. The statute uses the index for the region the property is in, so the ceiling is 8.7% in Los Angeles and Orange, 8.8% in the five Bay Area counties BLS indexes, 8.2% in San Diego, 8.1% in the Inland Empire, and 8.6% everywhere else on the California CPI. It resets every August. And it is a ceiling, not a forecast: single-family homes and condos not corporately owned can be exempt, and anything built in the last 15 years is exempt outright.",
  },

  "fhfa-hpi": {
    id: "fhfa-hpi",
    title: "House Price Index: metro quarterly and county annual",
    publisher: "Federal Housing Finance Agency",
    url: "https://www.fhfa.gov/data/hpi/datasets",
    asOf: "quarterly",
    kind: "published",
    caveat:
      "A repeat-sales index, not a median: it tracks what the SAME houses resold for, the right way to measure price change and the wrong way to read a level. Covers 28 California metros quarterly and all 58 counties annually, which is why the history follows your county rather than showing everyone San Diego. A US government work, redistributable freely, unlike Case-Shiller which this replaced. Each metro series splices FHFA's longer all-transactions index onto the more accurate expanded-data one at 1991; the two disagree by a couple of points a year, so the earliest stretch is the shape of what happened, not a precise measurement.",
  },

  "census-saipe": {
    id: "census-saipe",
    title: "Small Area Income and Poverty Estimates: median household income by county",
    publisher: "U.S. Census Bureau",
    url: "https://www.census.gov/programs-surveys/saipe.html",
    asOf: "2025",
    kind: "published",
    caveat:
      "What the households who actually live in a county earn, which is the only way to ask whether the people working somewhere can afford to live there. A statewide income measured against local prices answers a different question. A US government work, published annually with about a year's lag.",
  },

  "zillow-zhvi": {
    id: "zillow-zhvi",
    title: "Zillow Home Value Index, single-family, by county",
    publisher: "Zillow Research",
    url: "https://www.zillow.com/research/data/",
    asOf: "monthly",
    kind: "survey",
    caveat:
      "The typical value of a single-family home in the middle third of the market, not a median of what happened to sell, so it is steadier than a transaction median in the small counties. Used only as the dollar anchor that turns FHFA's unitless index into prices; every ratio on those panels divides it out. Free for non-commercial use with attribution.",
  },

  "irs-home-sale": {
    id: "irs-home-sale",
    title: "Publication 523, Selling Your Home",
    publisher: "Internal Revenue Service",
    url: "https://www.irs.gov/publications/p523",
    asOf: "2026-12-31",
    kind: "statutory",
    caveat:
      "Excludes up to $250,000 of gain on a main home, or $500,000 filing jointly, for sellers who meet its eligibility test. The page does not tax a gain above that.",
  },

} as const satisfies Record<string, Source>;

export type SourceId = keyof typeof SOURCES;

export function source(id: SourceId): Source {
  return SOURCES[id];
}

export function sourcesFor(ids: readonly SourceId[]): Source[] {
  return ids.map((id) => SOURCES[id]);
}
