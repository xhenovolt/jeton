# Jeton Changelog

Format: `MAJOR.MINOR.PATCH — YYYY-MM-DD — one-line reason`

Bump rules (used by `scripts/version.js`):

- **MAJOR** — architectural rebuild, breaking data-model change, module rewrite
  at the scale of the communication or invoice engine rewrites, or anything
  that requires a coordinated migration + deploy.
- **MINOR** — new feature or module (a new page, a new dashboard, a new
  end-to-end capability like prospect intelligence or media messaging).
- **PATCH** — bug fix, polish, copy change, additive idempotent migration,
  "coming soon" states, small UX improvements.

## 1.4.0 — 2027-01-01 — proper double-entry books under Finance: income statement, balance sheet, trial balance, journal, months that can be closed, income spread over the months it pays for; dashboard income no longer counts transfers; payments, expenses and transfers are saved whole or not at all

## 1.3.1 — 2027-01-01 — splash and full menu straight after signing in, no refresh needed; one official icon everywhere; changing money records needs a permission; the phone menu shows the person who is really signed in

## 1.3.0 — 2027-01-01 — withdrawals, limits, approved accounts, bills, airtime and staff pay from Jeton, once a DRAIS super admin allows money; DRAIS checks the password, limits and repeats

## 1.2.0 — 2027-01-01 — DRAIS can be run from Jeton: schools, plans, machines, payments, messages, monitoring and activity, with each person's own DRAIS permissions

## 1.1.4 — 2027-01-01 — safer sign-in, opening one school works again, DRAIS schools are no longer suspended automatically

## 1.1.3 — 2026-07-28 — Navbar crashed on null menu — coerce filter result

## 1.1.2 — 2026-07-28 — sidebar hydrates cached user before paint (useLayoutEffect)

## 1.1.1 — 2026-07-28 — fix build: force-dynamic on new authenticated pages

## 1.1.0 — 2026-07-27 — invoice theme editor UI with live preview

## 1.0.1 — 2026-07-27 — fix sidebar first-load flash + introduce versioning system

## 1.0.0 — 2026-07-28 — post-rebuild baseline

First tagged version. Consolidates months of work into a single production
baseline: identity architecture recovery, communication module rewrite
(direct + group + department channels, polling realtime, notifications,
RBAC hardening), prospects intelligence dashboard with dormancy engine,
invoice engine rebuild with theming + QR verification + audit trail +
historical import + deal reconciliation, and DRAIS shadow consumer.
