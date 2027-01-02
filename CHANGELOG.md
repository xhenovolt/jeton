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

## 1.20.2 — 2027-01-02 — old pages that crashed

- Documents → Templates, the old HR page and Document Settings (for people without the right) no longer crash. The old HR address opens HR Overview.
- Generated Documents, Obligations, Profile and role details no longer ask the database for things it does not have.
- Items: messages after saving or deleting show again, and a failed delete says so.
- Integrations: new keys for DRAIS can no longer be made up by Jeton, which would only have cut the connection.

## 1.20.1 — 2027-01-02 — Somebody who may not see company figures gets their own pages instead of an error and zeros; signing in no longer gets stuck on the login page after following a link into Jeton; the splash shows from the first moment and goes as soon as Jeton is ready; signing in returns to the page that was asked for; a temporary password no longer holds up the next person on the same browser; the Jeton icon on every page

## 1.20.0 — 2027-01-02 — One Approvals page shows everything that waits for a decision: shares, dividends, payments, advances, loans, pay runs, contracts, documents, new logins and requests for a right; it says why something cannot be decided yet, and the right people are told

## 1.19.0 — 2027-01-02 — A photo editor, faces beside names, and a choice of where files are kept

- Photo Editor (Designs and Media): a simple view to crop, straighten, brighten, filter, repair, change the background and write on a picture, and a view with all tools: layers with masks and mixing, selections, brushes, copying from another place, shapes, colour flow, levels, curves and filters. It opens from a person's photo and from the Media Library too. Everything happens in the browser until it is saved.
- The photo of an employee is shown beside their name in the menu, Team, Users, Departments, Payroll, messages and comments. A login that is not of the staff sees only its own.
- Settings, File Storage: a superadmin chooses Jeton's own storage or a Cloudinary account, by pasting its address. The login is tried out first, kept locked and never shown. If Cloudinary does not answer, the file is kept in Jeton's own storage. Photos and ID copies of people never go to Cloudinary.
- Repaired: uploading a design asset never worked; chat files and profile pictures failed without Cloudinary; the list of allowed chat files was not understood when it held endings such as pdf.

## 1.18.0 — 2027-01-02 — Photos and ID copies of employees and shareholders, and a menu in order

- Photo and papers: take a picture with the camera or choose a file, for every employee (Team) and shareholder. National ID front and back, passport, driving permit, certificate of registration, TIN, letters, CV and other papers, with the number and the last valid day.
- The lists show who has no photo or no valid ID, and the Control Check names them. Nothing is blocked because of it.
- Papers of employees need the new rights "People papers, view" and "manage"; those of shareholders follow the rights of the share register. Every opening, adding and removing is written in the audit log.
- Menu: links stand in the group where they belong, under the headings Daily, Business, Company, Technology and Administration. No page and no right changed. The group of the open page opens by itself, also for a single deal or school, and the narrow sidebar opens when a group is pressed. The phone menu and the sidebar now share the same rules.
- Phone bar: up to four pages that the person may open, and Menu has the same width as the others.
- Design Templates, Brand Kits and Design Assets had no link and are in the menu now.
- Fixed: backups wrote stored files, such as signed contracts and shareholder papers, in a form that could not be put back. Make a new backup to have them right.
- Migration 1009 (Jeton also makes this by itself).

## 1.17.0 — 2027-01-02 — Security and control: who changed what, ready-made roles, and a control check

- Fixed: somebody with the right to change logins or staff could give themselves, or others, the superadmin role. Only a superadmin can do that now, or change a superadmin's login. Nobody else changes their own role, the rights of a role they hold, or gives a role with more authority than their own.
- Audit Logs, What changed: the database writes down every change to money, people, rights, customers, shares, contracts and settings, with the values before and after, who, when and from where. Passwords and keys are never shown. Pay, shares and contracts only for those who may see them.
- Audit records can no longer be changed or deleted.
- Control Check, under Admin: logins of people who left, unused logins, too many rights in one hand, and controls that are switched off. It only looks.
- Roles, Ready-made roles: ten roles such as Accountant, HR administrator and Shareholder, to add with a press and change afterwards.
- Approval limit: also for taking a customer payment back, for entries written by hand in Accounting and for closing a month, and smaller payments of one day can be added up. All of it stays off until it is switched on. If the limit is already on, tick the new kinds under Settings.
- Fixed: approving or refusing a staff loan or an old salary advance never worked. An advance is now paid out in Payroll only, where the money is recorded.
- Bug reports and feature requests need the right to see them.
- Migrations 1007 and 1008 (Jeton also makes these by itself).

## 1.16.0 — 2027-01-02 — The other company reports: company position, money owed, customers kept and lost, and a bank check

- Reports, Company position: income, costs, profit, money in all accounts, what the company owns and owes and the owners' share, with the months next to each other. Every number is the one in Accounting.
- Reports, Money owed: what is left to pay on accepted deals and DRAIS invoices, by how late it is, and what the company owes, by how old it is.
- Reports, Customers kept and lost: new, renewed and lost customers in each of the last 12 months, and which renewals are due. A customer counts as lost 30 days after the paid time ended. DRAIS schools need DRAIS 2.54.31.
- Accounting, Reports has three more: income and expenses by month, every line of one account with its balance, and how the owners' share changed.
- Accounting, Bank check: tick what is on the statement of a bank, mobile money or cash account until it agrees. A check with a difference can be finished with the reason written down; the difference stays visible in the next one. No money record is changed.
- Every new report can be downloaded. Seeing them needs the rights for reports and finance; a bank check is changed by those who manage finance.
- Migration 1006 (Jeton also makes the tables by itself).

## 1.15.0 — 2027-01-01 — Shareholders: who owns the company, share changes and dividends

- Company, Shareholders holds the share register: the kinds of share, how many may be issued, who holds how many, and how it stood on any earlier day. Who owns what is always worked out from the completed share changes and is stored nowhere else.
- A share change (new shares, a transfer, shares taken back, a correction) is prepared, approved with the decision the company took on paper, and completed with the paper that completes it. Paying money or pressing one button never changes an owner. Nothing completed can be altered or deleted, in the database too; a mistake is corrected with a second change.
- What happened before Jeton can be entered from the company's papers in one step, with its real date.
- Money for shares is share capital in Accounting, never income. A declared dividend is owed until it is paid and is never a cost. Nothing is marked as paid until somebody records that it was.
- Shareholders with a login see only their own shares, dividends and papers under My Shares. They can ask for new shares and, if the company allows it, propose transfers. Salaries are never shown.
- The register and a statement for each shareholder as a PDF. Papers can be kept with each shareholder.
- New rights: see, manage, approve and record money for shareholders, and "See their own shares". Nobody has them until they are given. A second person for every approval can be switched on.
- The approval limit has a new kind of payment: dividends and money paid back to shareholders. Where the limit is already on, tick it under Settings, Approval Limit.
- Money above the nominal value of a share is counted as share capital too; an accountant can move it in Accounting.
- Migration 1005 (Jeton also makes the tables by itself). Older share tables are left as they are; rows in them are shown for comparison and used nowhere.

## 1.14.1 — 2027-01-01 — Changing a page now needs the right to change it

- Products, the sales pipeline, the knowledge base, systems (issues, changes, tech stack), proposals, the decision log, company branding, bug and feature statuses and the operations log could be changed by anybody who was signed in, or by anybody who was only allowed to look. They now ask for the matching right, on the server. Anybody may still report a bug, ask for a feature and comment.
- Two addresses asked nothing at all: deleting a recorded issue and ending a session. Both now need an administrator.
- The activity feed needs the right to view activity.
- Buttons a person may not use are no longer shown, and a refusal is said out loud instead of nothing happening.
- Rights an older database does not know yet are added when Admin → Permission Manager is opened, or by migration 1004. Nobody receives a right by this: give them to the roles that need them. A superadmin needs none.
- Pipeline: moving an entry to another stage works, the expected value is saved, and the stage counts show.
- Decision log: opening a decision works on a database made with migration 986, and whoever may view it can read it.
- Issues: “Mark Resolved” works.
- A test fails when a new address changes something without asking for a right.

## 1.14.0 — 2027-01-01 — A second person for large payments

- Settings, Approval Limit: a superadmin can switch on that a payment above an amount they choose waits until somebody
  else approves it. It is off until then, can be switched off at any time, and can be limited to some kinds: costs and things bought,
  transfers, money taken off an account by hand, salaries and taxes recorded as paid, and money sent through MarzPay, in Jeton and in DRAIS.
- Company, Payment Approvals: what waits, for whom, and what became of it. Nobody can approve their own. An approval is good for exactly
  what was asked, once, for 7 days; another amount or another person to pay needs a new one. Approving does not pay: the person who
  asked finishes it, with their password where one is needed.
- A refused payment keeps its approval. When the answer gets lost the approval is over, and the page says to check first.
- New right "Approve payments above the approval limit" (finance.approve). Superadmins have it.
- Transfers now says why a transfer was not recorded, instead of nothing.
- Migration 1003 only adds two tables. Jeton also makes them by itself.

## 1.13.0 — 2027-01-01 — Company reports under Reports: profit by product (costs can be given to a product), cash flow, recurring income and payroll cost, each with a download. The Revenue, Expenses and Deals tabs showed zeros and now show the real amounts.

## 1.12.0 — 2027-01-01 — Salaries can be sent through MarzPay, to mobile money and bank accounts (Payroll, Settings switches it on). Each salary goes out once, and counts as paid only when MarzPay confirms it; the charge is recorded as a cost. MarzPay callbacks signed in its newer way are now accepted.

## 1.11.0 — 2027-01-01 — Payroll: monthly pay runs with PAYE, NSSF and local service tax, advances, payslips, My Pay, and the cost in Accounting. ENCRYPTION_KEY may be any text of 16 characters or more

## 1.10.0 — 2027-01-01 — Work contracts and NDAs for every kind of worker: each clause can be changed, PDF with a QR code, signatures filled in or left blank

## 1.9.0 — 2027-01-01 — SMS in Jeton, through EgoSMS, Africa's Talking, UgaText or Yoola, with a backup provider

## 1.8.0 — 2027-01-01 — A Database page where a superadmin runs migrations and SQL (Admin, Database)

## 1.7.0 — 2027-01-01 — Schools belong to clients, school details, payments and history in Jeton, and a confirmation SMS. Adding a client works again

## 1.6.1 — 2027-01-01 — Many open tabs no longer use up the database connections and freeze Jeton

## 1.6.0 — 2027-01-01 — DRAIS payments, fees, withdrawals, staff pay and bills recorded once by themselves; income for every product the company sells; "Books" is now called "Accounting"

## 1.5.0 — 2027-01-01 — DRAIS subscriptions made in DRAIS, new looks, holiday greetings on the login

### Added
- Subscriptions opens on **DRAIS schools**: the list comes straight from DRAIS. When DRAIS cannot be reached, the last list you were shown appears with its date, and nothing can be changed until DRAIS answers.
- **New DRAIS subscription** makes the plan, its invoice and, when the money is already here, its payment in DRAIS itself. Needs DRAIS 2.54.27 or later, a connection that may make changes, and the DRAIS rights for schools and billing.
- Settings, Appearance: 37 colours or your own, and nine styles (corners, shadows, page colour, side menu). An administrator can make a look the company look. People who chose their own keep it.
- Settings, Login Page: layout, colours, words, and greetings for New Year, Christmas, Easter, the two Eids, Independence Day and other Ugandan days, each of which can be switched off. Your own messages for your own days, and a preview of any day.

### Changed
- Once Jeton is connected to DRAIS, a DRAIS subscription can no longer be added only in Jeton, because DRAIS would never know about it. The old ones stay under "Kept in Jeton".
- A chosen colour now reaches buttons and links on every screen. Before, it changed little more than the menu.

### Fixed
- Headings on the Appearance page could not be read in light mode.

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
