"""Regenerate lib/data/ca-fha-limits.ts from HUD's own loan-limit master file.

FHA has its OWN county loan limits and they are not the FHFA conforming limits
this project already ships. The engine used to check FHA loans against the
conforming table and, when they exceeded it, call them "a jumbo". An FHA loan is
never a jumbo: over the FHA limit it is simply not an FHA loan, which is a
different and worse problem for the borrower.

The two tables diverge by a lot below the ceiling, because they have different
floors. Both agencies set a county's limit at 115% of the area median sale
price, and both cap it at 150% of the national conforming baseline. But FHFA
FLOORS at the baseline ($832,750 for 2026) while FHA floors at 65% of it
($541,287). So in a county whose median is modest, FHFA reports the baseline and
FHA reports something far lower:

    Stanislaus   FHFA $832,750   FHA $545,100   (a $287,650 gap)
    Riverside    FHFA $832,750   FHA $690,000
    Sacramento   FHFA $832,750   FHA $764,750

Using the conforming limit for an FHA borrower in Stanislaus overstated what
FHA will insure by more than a quarter of a million dollars.

    uv run python scripts/fetch_fha_limits.py            # every year in YEARS
    uv run python scripts/fetch_fha_limits.py 2026 2027  # an explicit list

The output holds one table per year. Which year applies is decided in
lib/limit-year.ts from the date the page is opened, so no redeploy is needed on
1 January.

Source is HUD's CHUMS master file, the same records behind the lookup tool at
entp.hud.gov, published as a fixed-width text file with a documented layout:

    https://apps.hud.gov/pub/chums/file_layouts.html
    https://apps.hud.gov/pub/chums/cy2026-forward-limits.txt
    https://apps.hud.gov/pub/chums/cy2027-forward-limits.txt

Prefer this over the "Areas Above Floor and Below Ceiling" PDF. That PDF omits
every county at the floor or the ceiling, and its metro names are the giveaway
for why a partial parse is dangerous here: Alpine County sits in the
GARDNERVILLE RANCHOS, NV-CA metro, so a parse anchored on ", CA" silently drops
a county whose limit ($736,000) is neither the floor nor the ceiling.

Refuses to write unless, for every year, all 58 California counties are present,
every limit falls between the published floor and ceiling inclusive, the limit
types reconcile against the floor, and the floor and ceiling reconcile against
that year's FHFA conforming baseline (floor 65%, ceiling 150%). A silent partial parse would quietly hand somebody
a limit their loan does not qualify for.
"""

from __future__ import annotations

import re
import sys
import urllib.request
from pathlib import Path

# The national one-unit floor and ceiling for each year. Everything parsed below
# has to land inside these, and they have to reconcile with the conforming
# baseline in ca-loan-limits.ts (floor 65%, ceiling 150%).
#   2026: Mortgagee Letter 2025-23, effective for case numbers assigned on or
#         after January 1, 2026.
#         https://www.hud.gov/sites/dfiles/hudclips/documents/2025-23hsgml.pdf
#   2027: HUD press release 26-103 (4 December 2026), "effective for FHA case
#         numbers assigned on or after January 1, 2027".
#         https://www.hud.gov/news/hud-no-26-103
YEARS = {
    2026: {"floor": 541_287, "ceiling": 1_249_125},
    2027: {"floor": 556_010, "ceiling": 1_283_100},
}


def limits_url(year: int) -> str:
    return f"https://apps.hud.gov/pub/chums/cy{year}-forward-limits.txt"


REPO_ROOT = Path(__file__).resolve().parent.parent
OUT = REPO_ROOT / "lib" / "data" / "ca-fha-limits.ts"

# Fixed-width field positions, 1-indexed inclusive, from the layouts page.
# Converted to Python slices below.
FIELDS = {
    "msa_name": (11, 60),
    "soa_code": (61, 65),
    "limit_type": (66, 66),
    "median_price": (67, 73),
    "one_unit": (74, 80),
    "state": (102, 103),
    "fips": (104, 106),
    "county_name": (133, 147),
}


def field(line: str, name: str) -> str:
    start, end = FIELDS[name]
    return line[start - 1 : end].strip()


def title_case_county(raw: str) -> str:
    """Undo HUD's 15-character truncation of '<NAME> COUNTY'.

    The field is X(15), so 'LOS ANGELES COUNTY' arrives as 'LOS ANGELES COU'
    and 'SAN FRANCISCO COUNTY' as 'SAN FRANCISCO C'. Stripping a whole trailing
    'COUNTY' misses every one of those, which is what the reconciliation guard
    caught: ten counties came through with names like 'Santa Cruz Coun'. Strip
    any PREFIX of 'COUNTY' instead, then repair the two names long enough for
    the truncation to eat into the name itself.
    """
    name = re.sub(r"\s+C(O(U(N(T(Y)?)?)?)?)?$", "", raw).strip()
    # Fifteen characters is not enough for these two even before ' COUNTY'.
    repairs = {"SAN LUIS OBISP": "SAN LUIS OBISPO"}
    name = repairs.get(name, name)
    return " ".join(w.capitalize() for w in name.split())


def fetch(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": "three-blueberries/1.0"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read().decode("latin-1")


def parse_year(year: int, expected: set[str], conforming_baseline: int, conforming_ceiling: int) -> dict[str, dict[str, object]]:
    floor = YEARS[year]["floor"]
    ceiling = YEARS[year]["ceiling"]
    text = fetch(limits_url(year))

    counties: dict[str, dict[str, object]] = {}
    for line in text.splitlines():
        if len(line) < 147:
            continue
        if field(line, "state") != "CA":
            continue
        # 203B is the standard forward-mortgage Section of the Act. Anything
        # else in this file is a special program with its own limits.
        if field(line, "soa_code") != "203B":
            continue

        name = title_case_county(field(line, "county_name"))
        one_unit = int(field(line, "one_unit"))
        counties[name] = {
            "limit": one_unit,
            "median": int(field(line, "median_price")),
            "high_cost": field(line, "limit_type") == "H",
            "msa": field(line, "msa_name"),
            "fips": field(line, "fips"),
        }

    # --- reconciliation, before anything is written --------------------------
    problems: list[str] = []

    # HUD truncates: 65% of $832,750 is $541,287.50 and the floor is $541,287.
    if conforming_baseline * 65 // 100 != floor:
        problems.append(f"{year}: floor ${floor:,} is not 65% of the FHFA baseline ${conforming_baseline:,}")
    if ceiling != conforming_ceiling or ceiling != conforming_baseline * 1.5:
        problems.append(f"{year}: ceiling ${ceiling:,} is not 150% of the FHFA baseline / the FHFA ceiling ${conforming_ceiling:,}")

    if len(counties) != 58:
        problems.append(f"{year}: expected 58 California counties, parsed {len(counties)}")

    for name, entry in counties.items():
        limit = entry["limit"]
        assert isinstance(limit, int)
        if not floor <= limit <= ceiling:
            problems.append(f"{year} {name}: ${limit:,} is outside the published floor/ceiling band")
        # 'S' means the county is AT the national floor. If HUD says standard
        # and the number is not the floor, one of the two is being misread.
        if not entry["high_cost"] and limit != floor:
            problems.append(f"{year} {name}: typed Standard but the limit is ${limit:,}, not the floor")
        if entry["high_cost"] and limit <= floor:
            problems.append(f"{year} {name}: typed High Cost but the limit is at or below the floor")

    # Cross-check against the names the rest of the project uses, so a HUD
    # renaming cannot silently produce a county this codebase cannot look up.
    missing = expected - counties.keys()
    extra = counties.keys() - expected
    if missing:
        problems.append(f"{year}: missing from the HUD parse: {sorted(missing)}")
    if extra:
        problems.append(f"{year}: parsed counties this project does not know: {sorted(extra)}")

    if problems:
        print("REFUSING TO WRITE. The parse did not reconcile:", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
        sys.exit(1)
    return counties


def read_conforming() -> tuple[set[str], dict[int, int], dict[int, int]]:
    """County names and the per-year baseline and ceiling from the FHFA file."""
    text = (REPO_ROOT / "lib" / "data" / "ca-loan-limits.ts").read_text()
    known = re.findall(r"^    (?:\"([^\"]+)\"|([A-Za-z]+)): \d+,$", text, re.M)
    names = {a or b for a, b in known}

    def table(const: str) -> dict[int, int]:
        block = re.search(const + r"[^{]*\{(.*?)\};", text, re.S)
        assert block, f"{const} not found in ca-loan-limits.ts"
        return {int(y): int(v) for y, v in re.findall(r"(\d{4}): (\d+),", block.group(1))}

    return names, table("CONFORMING_BASELINE_BY_YEAR"), table("CONFORMING_CEILING_BY_YEAR")


def main() -> None:
    years = sorted(int(a) for a in sys.argv[1:]) or sorted(YEARS)
    for y in years:
        if y not in YEARS:
            sys.exit(f"No floor/ceiling for {y} in YEARS. Add it from HUD's announcement first.")

    expected, baselines, ceilings = read_conforming()
    for y in years:
        if y not in baselines:
            sys.exit(f"ca-loan-limits.ts has no {y} table. Run npm run data:loan-limits first.")

    by_year = {y: parse_year(y, expected, baselines[y], ceilings[y]) for y in years}

    # --- emit ----------------------------------------------------------------
    lines = [
        "/**",
        " * GENERATED FILE. Do not hand-edit. Run `npm run data:fha-limits`.",
        " *",
        f" * FHA's own one-unit forward mortgage limit for every California county, CY{', CY'.join(str(y) for y in years)},",
        " * from HUD's CHUMS master files. This is the same record behind HUD's lookup",
        " * tool at entp.hud.gov, not a summary of it.",
        " *",
        " * THESE ARE NOT THE CONFORMING LIMITS. Both agencies set a county at 115% of",
        " * its area median sale price and cap it at 150% of the conforming baseline, but",
        " * FHFA floors at the baseline while FHA floors at 65% of it. Below the ceiling",
        " * the two diverge by a lot: in 2026 Stanislaus was $832,750 conforming and",
        " * $545,100 FHA.",
        " *",
    ]
    for y in years:
        counties = by_year[y]
        floor, ceiling = YEARS[y]["floor"], YEARS[y]["ceiling"]
        at_floor = sum(1 for e in counties.values() if not e["high_cost"])
        at_ceiling = sum(1 for e in counties.values() if e["limit"] == ceiling)
        between = 58 - at_floor - at_ceiling
        lines.append(
            f" * {y}: {at_floor} counties at the national floor of ${floor:,}, "
            f"{at_ceiling} at the ceiling of ${ceiling:,}, {between} in between."
        )
    lines += [
        " *",
        " * `medianPrice` is HUD's own median sale price estimate for the county, which is",
        " * what the limit is calculated from. It is NOT a current market median and must",
        " * not be presented as one: HUD uses the highest year since 2008 and the",
        " * high-price county within a metro, so it runs ahead of what houses are selling",
        " * for today.",
        " *",
        " * One table per year. Which year applies is decided in lib/limit-year.ts from",
        " * the date the page is opened.",
        " */",
        "",
        'import type { CaCounty, LoanLimitYear } from "./ca-loan-limits.ts";',
        "",
        "/** The most FHA will insure in a one-unit property anywhere, and the least, per year. */",
        "export const FHA_NATIONAL_FLOOR_BY_YEAR: Record<LoanLimitYear, number> = {",
        *[f"  {y}: {YEARS[y]['floor']}," for y in years],
        "};",
        "export const FHA_NATIONAL_CEILING_BY_YEAR: Record<LoanLimitYear, number> = {",
        *[f"  {y}: {YEARS[y]['ceiling']}," for y in years],
        "};",
        "",
        "export interface FhaCountyLimit {",
        "  /** One-unit forward mortgage limit. */",
        "  limit: number;",
        "  /** HUD's median sale price estimate, which the limit is 115% of. Not a market median. */",
        "  medianPrice: number;",
        "  /** False means the county is at the national floor. */",
        "  highCost: boolean;",
        "}",
        "",
        "export const CA_FHA_LIMITS_BY_YEAR: Record<LoanLimitYear, Record<CaCounty, FhaCountyLimit>> = {",
    ]
    for y in years:
        lines.append(f"  {y}: {{")
        counties = by_year[y]
        for name in sorted(counties):
            entry = counties[name]
            key = f'"{name}"' if " " in name else name
            lines.append(
                f"    {key}: {{ limit: {entry['limit']}, medianPrice: {entry['median']}, "
                f"highCost: {str(entry['high_cost']).lower()} }},"
            )
        lines.append("  },")
    lines += [
        "};",
        "",
        "/** FHA's one-unit limit for a county in a given year. Never the conforming limit. */",
        "export function fhaLimitFor(county: CaCounty, year: LoanLimitYear): number {",
        "  return CA_FHA_LIMITS_BY_YEAR[year][county].limit;",
        "}",
        "",
    ]

    OUT.write_text("\n".join(lines), encoding="utf-8")
    print(f"wrote {OUT.relative_to(REPO_ROOT)}")
    for y in years:
        counties = by_year[y]
        ranked = sorted(counties.items(), key=lambda kv: kv[1]["limit"])
        print(f"  {y}: lowest {ranked[0][0]} ${ranked[0][1]['limit']:,}, highest {ranked[-1][0]} ${ranked[-1][1]['limit']:,}")


if __name__ == "__main__":
    main()
