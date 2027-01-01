import Link from 'next/link';
import { ArrowRight, BarChart3, TrendingUp, DollarSign, Users } from 'lucide-react';

export const metadata = { title: 'Reports — Jeton Docs' };

const reports = [
  { icon: TrendingUp, name: 'Profit by product', desc: 'Income and costs of each product for the days you choose. Say which product a cost is for; the rest is shared. The total is the profit in Accounting.' },
  { icon: BarChart3, name: 'Cash flow', desc: 'Money that came in and went out each month, and why. Moves between our own accounts are left out.' },
  { icon: DollarSign, name: 'Recurring income', desc: 'What running subscriptions bring in each month, with the DRAIS schools from DRAIS itself.' },
  { icon: Users, name: 'Payroll cost', desc: 'What staff cost each month, with PAYE and NSSF, from approved pay runs.' },
  { icon: BarChart3, name: 'Overview, Revenue, Expenses and Deals', desc: 'Totals of all money records so far, by way of payment, category and state.' },
];

export default function ReportsPage() {
  return (
    <div className="max-w-3xl">
      <div className="mb-8">
        <div className="flex items-center gap-2 text-sm text-muted-foreground mb-3">
          <Link href="/docs" className="hover:text-foreground">Documentation</Link>
          <span>/</span>
          <span>Reports</span>
        </div>
        <h1 className="text-3xl font-bold text-foreground mb-3">Reports & Analytics</h1>
        <p className="text-muted-foreground text-lg leading-relaxed">
          Understand your business performance with built-in reports across pipeline, revenue, and expenses.
        </p>
      </div>

      <div className="space-y-8">
        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4">Available Reports</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {reports.map(({ icon: Icon, name, desc }) => (
              <div key={name} className="border border-border rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Icon className="w-4 h-4 text-primary" />
                  <h3 className="font-medium text-foreground text-sm">{name}</h3>
                </div>
                <p className="text-xs text-muted-foreground">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4">Filtering & Date Ranges</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Profit by product and cash flow start with this financial year, and payroll cost too. Choose other days or months at the top. Overview, Revenue, Expenses and Deals always show everything.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4">Exporting Data</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            <strong className="text-foreground">Download</strong> on a company report saves it as a file that opens in Excel. It has the days you chose.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-semibold text-foreground mb-4">Dashboard Widgets</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            The main dashboard auto-populates the most important metrics: total pipeline value, collected revenue this month, overdue invoices, and recent activity. These widgets pull from the same data as the full reports.
          </p>
        </section>
      </div>

      <div className="mt-8 pt-6 border-t border-border flex justify-between">
        <Link href="/docs/invoicing" className="flex items-center gap-1 text-sm text-primary hover:underline">← Invoicing</Link>
        <Link href="/docs/users" className="flex items-center gap-1 text-sm text-primary hover:underline">User Management <ArrowRight size={14} /></Link>
      </div>
    </div>
  );
}
