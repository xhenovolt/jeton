import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

export const metadata = { title: 'Finance — Jeton Docs' };

const accountTypes = [
  { type: 'Asset', examples: 'Bank accounts, receivables, equipment', normal: 'Debit' },
  { type: 'Liability', examples: 'Loans, payables, credit card', normal: 'Credit' },
  { type: 'Equity', examples: 'Owner capital, retained earnings', normal: 'Credit' },
  { type: 'Revenue', examples: 'Client payments, service income', normal: 'Credit' },
  { type: 'Expense', examples: 'Software, payroll, rent, marketing', normal: 'Debit' },
];

export default function FinancePage() {
  return (
    <div className="max-w-3xl">
      <div className="mb-8">
        <div className="flex items-center gap-2 text-sm text-muted-foreground mb-3">
          <Link href="/docs" className="hover:text-foreground">Documentation</Link>
          <span>/</span>
          <span>Finance</span>
        </div>
        <h1 className="text-3xl font-bold text-foreground mb-3">Finance & Accounting</h1>
        <p className="text-muted-foreground text-lg leading-relaxed">
          Double-entry bookkeeping, chart of accounts, ledger, expenses, budgets, and transfers — all in one module.
        </p>
      </div>

      <div className="space-y-8">
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4">Chart of Accounts</h2>
          <p className="text-sm text-muted-foreground mb-4 leading-relaxed">
            Your chart of accounts is the backbone of your financial records. Every transaction is assigned to at least two accounts (debit and credit). Jeton creates the accounts when accounting starts, and you can add your own at any time.
          </p>
          <div className="border border-border rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left px-4 py-2 font-medium text-foreground">Type</th>
                  <th className="text-left px-4 py-2 font-medium text-foreground">Examples</th>
                  <th className="text-left px-4 py-2 font-medium text-foreground">Normal Balance</th>
                </tr>
              </thead>
              <tbody>
                {accountTypes.map((row, i) => (
                  <tr key={row.type} className={i % 2 === 0 ? 'bg-background' : 'bg-muted/20'}>
                    <td className="px-4 py-2 font-medium text-foreground">{row.type}</td>
                    <td className="px-4 py-2 text-muted-foreground">{row.examples}</td>
                    <td className="px-4 py-2">
                      <span className={`text-xs font-mono px-1.5 py-0.5 rounded ${row.normal === 'Debit' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'} dark:bg-red-900/30 dark:text-red-300 dark:bg-green-900/30 dark:text-green-300`}>{row.normal}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4">Accounting</h2>
          <ol className="space-y-3 text-sm text-muted-foreground">
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">1.</span>Go to <strong className="text-foreground">Finance → Accounting</strong>, compare each opening balance with the bank statement or the phone, and press Start accounting</li>
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">2.</span>Record payments, expenses and transfers as before. They go into Accounting by themselves</li>
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">3.</span>Look at To check now and then. It lists money that Jeton cannot place and accounts that do not agree</li>
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">4.</span>When a customer pays for many months, find the payment in the Journal and press Spread over months</li>
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">5.</span>Close each month when it is finished. A record added later for that month then counts on the first open day</li>
          </ol>
          <p className="mt-4 text-sm text-muted-foreground leading-relaxed">Entries are never changed or deleted. A mistake is corrected with an equal and opposite entry. Accounting does not yet work out depreciation, tax, or changes in the value of foreign money you hold.</p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4">Income by Product</h2>
          <ol className="space-y-3 text-sm text-muted-foreground">
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">1.</span>Choose the system on each deal. Its payments then count for that product under <strong className="text-foreground">Finance → Income by Product</strong></li>
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">2.</span>For DRAIS, open the DRAIS payments tab and switch it on once. School payments, MarzPay fees, staff pay and bills are then recorded by themselves, each one once</li>
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">3.</span>When DRAIS cannot say where money is, it waits for you under Waiting for you. Jeton can remember your answer</li>
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">4.</span>Look at MarzPay and Jeton compared now and then. Nothing is corrected by itself</li>
          </ol>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4">Recording Expenses</h2>
          <ol className="space-y-3 text-sm text-muted-foreground">
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">1.</span>Go to <strong className="text-foreground">Finance → Expenses → New Expense</strong></li>
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">2.</span>Select the expense category and account</li>
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">3.</span>Enter the amount and date</li>
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">4.</span>Optionally attach a receipt or note</li>
            <li className="flex gap-3"><span className="font-bold text-foreground min-w-5">5.</span>Save — a debit/credit entry is automatically created in the ledger</li>
          </ol>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4">Account Transfers</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Moving money between your own accounts (e.g., from a checking account to savings) is recorded as a <strong className="text-foreground">transfer</strong>. Transfers create offsetting ledger entries so your net position doesn't change — only the account balances shift.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4">Budgets</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Create monthly or annual budgets per expense category. Jeton tracks your actuals against budgeted amounts in real-time, surfacing overspending via alerts in the Reports module.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4">General Ledger</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The ledger is a chronological record of every debit and credit in your system. You cannot edit ledger entries — they are immutable. To correct an entry, create a reversing entry.
          </p>
        </section>
      </div>

      <div className="mt-8 pt-6 border-t border-border flex justify-between">
        <Link href="/docs/deals" className="flex items-center gap-1 text-sm text-primary hover:underline">← Deals</Link>
        <Link href="/docs/invoicing" className="flex items-center gap-1 text-sm text-primary hover:underline">Invoicing <ArrowRight size={14} /></Link>
      </div>
    </div>
  );
}
