/**
 * Per-minute USD rates for GitHub-hosted runners on PRIVATE repositories.
 *
 * Source: GitHub Docs, "Actions runner pricing"
 *   https://docs.github.com/en/billing/reference/actions-runner-pricing
 * Verified: 2026-07-04
 *
 * These reflect the January 1, 2026 GitHub Actions pricing update (up to a
 * 39% cut to hosted-runner rates, with the new per-minute platform charge
 * already folded into the published numbers below). If GitHub changes these
 * again, re-check the URL above and update the numbers + this date.
 *
 * Notes:
 *  - These are the standard 2-core (Linux/Windows) / 3-or-4-core (macOS)
 *    runner rates. Larger runners (4-core+, xlarge, etc.) bill at higher
 *    rates not represented here.
 *  - Public repositories get unlimited free Actions minutes on standard
 *    runners, so this dollar model does not apply to them - it's a
 *    "what this would cost on a private repo" estimate only.
 *  - Self-hosted runners have no GitHub-billed per-minute cost at all
 *    (see README for the current caveats around that).
 */
export const RATES_USD_PER_MINUTE = {
  linux: 0.006,
  windows: 0.010,
  macos: 0.062,
};
