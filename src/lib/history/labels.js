/** Plain names for what the change history holds, and who may see which part. No database here. */
export const TABLES = {
  accounts: 'Account', payments: 'Customer payment', expenses: 'Expense', transfers: 'Transfer', ledger: 'Money record', budgets: 'Budget', invoices: 'Invoice', invoice_items: 'Invoice line', account_mutations: 'Account correction', exchange_rates: 'Exchange rate',
  bank_checks: 'Bank check', gl_accounts: 'Accounting account', gl_settings: 'Accounting settings', payment_approval_settings: 'Approval limit',
  deals: 'Deal', clients: 'Client', subscriptions: 'Subscription', licenses: 'Licence', products: 'Product', services: 'Service', offerings: 'Offering', pricing_plans: 'Price plan', pricing_cycles: 'Price', proposals: 'Proposal', client_schools: 'School of a client',
  users: 'Login', staff: 'Staff member', roles: 'Role', role_permissions: 'Right of a role', user_roles: 'Role of a login', staff_roles: 'Role of a staff member', user_permissions: 'Right of a login', permissions: 'Right', departments: 'Department',
  salary_advances: 'Salary advance', employee_loans: 'Staff loan', loan_repayments: 'Loan repayment', salary_accounts: 'Salary account', employee_accounts: 'Staff account', payouts: 'Payout', payroll_people: 'Pay of a person', payroll_runs: 'Pay run', payroll_payments: 'Salary payment', payroll_owners: 'Payroll owner', payroll_advance_terms: 'Advance terms', payroll_sends: 'Salary sent through MarzPay',
  equity_classes: 'Kind of share', equity_holders: 'Shareholder', equity_moves: 'Share change', equity_money: 'Money with a shareholder', equity_dividends: 'Dividend', equity_values: 'Share value',
  documents: 'Document', document_approvals: 'Document approval', document_permissions: 'Document access', worker_contracts: 'Contract', worker_contract_texts: 'Contract text', company_branding: 'Company branding',
  marzpay_accounts: 'MarzPay account', sms_providers: 'SMS provider', drais_control_key: 'Key to DRAIS', tech_stack_credentials: 'System credential', external_connections: 'Connection', system_settings: 'System setting', company_settings: 'Company setting', payroll_settings: 'Payroll setting', equity_settings: 'Share setting',
};
/** Seeing the trail does not mean seeing everybody's salary or the shareholders. */
export const PAY = ['salary_advances', 'employee_loans', 'loan_repayments', 'salary_accounts', 'employee_accounts', 'payouts', 'payroll_people', 'payroll_runs', 'payroll_payments', 'payroll_owners', 'payroll_advance_terms', 'payroll_sends', 'payroll_settings'];
export const SHARES = ['equity_classes', 'equity_holders', 'equity_moves', 'equity_money', 'equity_dividends', 'equity_values', 'equity_settings'];
export const CONTRACTS = ['worker_contracts', 'worker_contract_texts'];
export const PAY_FIELDS = ['salary', 'salary_currency', 'salary_account_id'];
/** Columns that point to something with a name. */
export const POINTS = {
  account_id: 'accounts', from_account_id: 'accounts', to_account_id: 'accounts', ledger_account_id: 'accounts', salary_account_id: 'accounts', role_id: 'roles', permission_id: 'permissions', client_id: 'clients', deal_id: 'deals', product_id: 'products', department_id: 'departments',
  staff_id: 'staff', manager_id: 'staff', user_id: 'users', linked_user_id: 'users', created_by: 'users', updated_by: 'users', changed_by: 'users', approved_by: 'users', requested_by: 'users', performed_by: 'users', approver_id: 'users', assigned_by: 'users', deactivated_by: 'users', holder_id: 'equity_holders', class_id: 'equity_classes',
};
const title = (j) => [j?.name, j?.title, j?.company_name, j?.full_name, j?.alias, j?.description, j?.invoice_number, j?.reference, j?.email, j?.key].find((v) => typeof v === 'string' && v.trim() && v !== 'hidden') ?? null;
export const nameOf = (tbl, j) => (tbl === 'permissions' && j?.module ? `${j.module} ${j.action}`.replace(/_/g, ' ') : title(j))?.slice(0, 120) ?? null;
