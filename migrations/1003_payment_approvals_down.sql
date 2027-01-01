-- Removes approval limits and the list of who approved what. Payments already recorded stay as they are; the audit log keeps the approvals.
DROP TABLE IF EXISTS payment_approvals, payment_approval_settings;
