-- Removes payroll. Pay runs and payslips are lost; expenses, the ledger and salary advances stay as they are.
DROP TABLE IF EXISTS payroll_advance_terms, payroll_recoveries, payroll_lines, payroll_payments, payroll_runs, payroll_people, payroll_settings;
