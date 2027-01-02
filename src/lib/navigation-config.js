/**
 * Navigation Configuration - JETON FOUNDER OS
 *
 * Single Source of Truth for all navigation
 * Core model: Systems → Deals → Payments → Licenses
 *
 * Every route here exists in /src/app/app/
 */

import {
  Home,
  Target,
  Briefcase,
  DollarSign,
  Package,
  BarChart3,
  Settings,
  Shield,
  Palette,
  Type,
  Monitor,
  Building2,
  Users,
  Activity,
  Layers,
  Workflow,
  PieChart,
  BookOpen,
  Wrench,
  Image,
  Calculator,
  ClipboardCheck,
  GitBranch,
  Brain,
  BoxSelect,
  FileText,
  Bug,
  Zap,
  Crown,
  Code2,
  BookMarked,
  Bell,
  MessageCircle,
  MessageSquareText,
  CreditCard,
  Tag,
  Grid3X3,
  Banknote,
  TrendingUp,
} from 'lucide-react';

/**
 * FOUNDER NAVIGATION
 * Systems → Deals → Payments → Licenses
 */
export const menuItems = [
  // === PRIMARY ===
  {
    label: 'Dashboard',
    href: '/app/dashboard',
    icon: Home,
    category: 'primary',
    permission: 'dashboard.view',
  },
  {
    label: 'Command Center',
    href: '/app/command-center',
    icon: Zap,
    category: 'primary',
    permission: 'command_center.view',
    minHierarchy: 3,
  },
  {
    label: 'Activity',
    href: '/app/activity',
    icon: Activity,
    category: 'primary',
    module: 'activity_logs',
    permission: 'activity_logs.view',
  },
  {
    label: 'Notifications',
    href: '/app/notifications',
    icon: Bell,
    category: 'primary',
    // Visible to all authenticated users — no permission required
  },
  {
    label: 'Messages',
    href: '/app/communication',
    icon: MessageCircle,
    category: 'primary',
    permission: 'communication.view',
  },
  {
    label: 'SMS',
    href: '/app/sms',
    icon: MessageSquareText,
    category: 'primary',
    permission: 'sms.view',
  },

  // === SYSTEMS (core IP) ===
  {
    label: 'Systems',
    icon: Monitor,
    category: 'sections',
    module: 'systems',
    submenu: [
      { label: 'All Systems', href: '/app/systems', description: 'Software platforms built by Xhenvolt', permission: 'systems.view' },
      { label: 'Licenses', href: '/app/licenses', description: 'Active license registry', permission: 'licenses.view' },
      { label: 'Operations Log', href: '/app/operations', description: 'Daily founder workflow log', permission: 'operations.view' },
      { label: 'Dev Costs', href: '/app/system-costs', description: 'System development cost tracking', permission: 'systems.view' },
    ],
  },

  // === SERVICES ===
  {
    label: 'Services',
    href: '/app/services',
    icon: Layers,
    category: 'sections',
    module: 'services',
    permission: 'services.view',
  },

  // === SALES PIPELINE ===
  {
    label: 'Pipeline',
    icon: Target,
    category: 'sections',
    module: 'pipeline',
    submenu: [
      { label: 'Pipeline Board', href: '/app/pipeline', description: 'Visual pipeline intelligence', permission: 'pipeline.view' },
      { label: 'Prospects', href: '/app/prospects', description: 'Track and qualify leads', permission: 'prospects.view' },
      { label: 'Intelligence', href: '/app/prospects/intelligence', description: 'Follow-up discipline & dormancy', permission: 'prospects.view' },
      { label: 'Proposals', href: '/app/proposals', description: 'DRAIS sales proposals', permission: 'prospects.view' },
      { label: 'Follow-ups', href: '/app/followups', description: 'Scheduled touchpoints', permission: 'prospects.view' },
      { label: 'Clients', href: '/app/clients', description: 'Converted prospects', permission: 'clients.view' },
    ],
  },

  // === DEALS & PAYMENTS ===
  {
    label: 'Deals',
    icon: Briefcase,
    category: 'sections',
    module: 'deals',
    submenu: [
      { label: 'All Deals', href: '/app/deals', description: 'Active and completed deals', permission: 'deals.view' },
      { label: 'New Deal', href: '/app/deals/new', description: 'Record a licensing deal', permission: 'deals.create' },
      { label: 'Obligations', href: '/app/obligations', description: 'Client deliverable tracking', permission: 'obligations.view' },
      { label: 'Payments', href: '/app/payments', description: 'Payment records', permission: 'payments.view' },
      { label: 'Invoices', href: '/app/invoices', description: 'Generated invoices & PDFs', permission: 'invoices.view' },
      { label: 'Allocations', href: '/app/allocations', description: 'Money allocation tracking', permission: 'allocations.view' },
    ],
  },

  // === PRODUCTS ===
  {
    label: 'Products',
    href: '/app/products',
    icon: Package,
    category: 'sections',
    module: 'products',
    permission: 'products.view',
  },

  // === COMPANY ===
  {
    label: 'Company',
    icon: Building2,
    category: 'sections',
    submenu: [
      { label: 'Staff', href: '/app/staff', description: 'Team members & hierarchy', permission: 'staff.view' },
      { label: 'Contracts', href: '/app/contracts', description: 'Work contracts & NDAs', permission: 'contracts.view' },
      { label: 'Payroll', href: '/app/payroll', description: 'Salaries, payslips, PAYE and NSSF', permission: 'payroll.view' },
      { label: 'My Pay', href: '/app/my-pay', description: 'Your own payslips', permission: null },
      { label: 'Shareholders', href: '/app/shareholders', description: 'Who owns the company, share changes and dividends', permission: 'shareholders.view' },
      { label: 'My Shares', href: '/app/my-shares', description: 'Your own shares and dividends', permission: 'my_shares.view' },
      { label: 'Payment Approvals', href: '/app/payment-approvals', description: 'Payments waiting for a second person', permission: null },
      { label: 'Org Hierarchy', href: '/app/org-hierarchy', description: 'Department & role tree', permission: 'staff.view' },
      { label: 'Control Tower', href: '/app/control-tower', description: 'Authority & structural health', permission: 'staff.view' },
      { label: 'Items', href: '/app/items', description: 'Unified assets, tools & infrastructure', permission: 'assets.view' },
      { label: 'Knowledge Base', href: '/app/knowledge', description: 'Company IP & documentation', permission: 'knowledge.view' },
      { label: 'Liabilities', href: '/app/liabilities', description: 'Obligations and debts', permission: 'finance.view' },
      { label: 'Offerings', href: '/app/offerings', description: 'Service catalog', permission: 'offerings.view' },
      { label: 'Media', href: '/app/media', description: 'Files, images & documents', permission: 'media.view' },
    ],
  },

  // === FINANCE ===
  {
    label: 'Finance',
    icon: DollarSign,
    category: 'sections',
    module: 'finance',
    submenu: [
      { label: 'Overview', href: '/app/finance', description: 'Financial dashboard', permission: 'finance.view' },
      { label: 'Accounting', href: '/app/finance/books', description: 'Profit, balance sheet and journal', permission: 'finance.view' },
      { label: 'Income by Product', href: '/app/finance/products', description: 'What each product brings in, and DRAIS payments', permission: 'finance.view' },
      { label: 'Accounts', href: '/app/finance/accounts', description: 'Bank and cash accounts', permission: 'accounts.view' },
      { label: 'Ledger', href: '/app/finance/ledger', description: 'Transaction history', permission: 'finance.view' },
      { label: 'Expenses', href: '/app/finance/expenses', description: 'Track spending', permission: 'expenses.view' },
      { label: 'Transfers', href: '/app/finance/transfers', description: 'Move between accounts', permission: 'finance.view' },
      { label: 'Budgets', href: '/app/finance/budgets', description: 'Spending limits', permission: 'budgets.view' },
      { label: '---', href: '#', description: '', permission: null },
      { label: 'Banking', href: '/app/finance/banking', description: 'Internal banking system', permission: 'finance.manage' },
      { label: 'MarzPay', href: '/app/finance/marzpay', description: 'Mobile money accounts & collections', permission: 'finance.manage' },
      { label: 'Employee Loans', href: '/app/finance/loans', description: 'Peer-to-peer loans', permission: 'finance.manage' },
      { label: 'Salary Advances', href: '/app/finance/advances', description: 'Advance disbursements', permission: 'finance.manage' },
    ],
  },

  // === DOCS ===
  {
    label: 'Docs',
    href: '/app/docs',
    icon: BookOpen,
    category: 'sections',
    module: 'knowledge',
    permission: 'knowledge.view',
  },

  // === INTELLIGENCE ===
  {
    label: 'Intelligence',
    icon: Brain,
    category: 'sections',
    module: 'intelligence',
    submenu: [
      { label: 'Dashboard', href: '/app/intelligence', description: 'Role-based intelligence overview', permission: 'intelligence.view' },
      { label: 'Tech Stacks', href: '/app/tech-intelligence', description: 'Reusable technology stacks', permission: 'systems.view' },
      // Points at /app/issues, which is the real (previously nav-orphaned)
      // engineering surface: auto-logged errors plus manual issue reports.
      // /app/engineering never existed as a page; /app/engineering/page.js is
      // now a redirect here so older links keep working.
      { label: 'Engineering', href: '/app/issues', description: 'Errors, bugs & issue tracking', permission: 'bug_tracking.view' },
      { label: 'Issue Intelligence', href: '/app/issue-intelligence', description: 'Root causes & resolutions', permission: 'issue_intelligence.view' },
      { label: 'Financial', href: '/app/financial-intelligence', description: 'Capital allocation & revenue', permission: 'finance.view' },
      { label: 'HRM', href: '/app/hrm', description: 'Employees & departments', permission: 'hrm.view' },
      { label: 'Documents', href: '/app/documents', description: 'Document center', permission: 'documents.view' },
      { label: 'Decision Log', href: '/app/decision-log', description: 'Key decisions & rationale', permission: 'decision_logs.view' },
    ],
  },

  // === DESIGNS ===
  {
    label: 'Designs',
    icon: Palette,
    category: 'sections',
    module: 'designs',
    submenu: [
      { label: 'My Designs', href: '/app/designs', description: 'Design gallery & templates', permission: 'designs.view' },
      { label: 'New Design', href: '/app/designs/editor/new', description: 'Open blank canvas editor', permission: 'designs.create' },
    ],
  },

  // === PRICING & SUBSCRIPTIONS ===
  {
    label: 'Pricing',
    icon: Tag,
    category: 'sections',
    module: 'pricing',
    submenu: [
      { label: 'Pricing Plans', href: '/app/pricing', description: 'Centralized pricing for all systems', permission: 'pricing.view' },
      { label: 'Subscriptions', href: '/app/subscriptions', description: 'Client subscription management', permission: 'subscriptions.view' },
    ],
  },

  // === REPORTS ===
  {
    label: 'Reports',
    href: '/app/reports',
    icon: BarChart3,
    category: 'sections',
    module: 'reports',
    permission: 'reports.view',
  },

  // === DRAIS CONTROL ===
  {
    label: 'DRAIS Control',
    icon: Workflow,
    category: 'sections',
    module: 'drais',
    submenu: [
      { label: 'Overview', href: '/app/dashboard/drais/control', description: 'What DRAIS looks like now', permission: 'drais.view' },
      { label: 'Schools', href: '/app/dashboard/drais/control/schools', description: 'Every school and what it uses', permission: 'drais.view' },
      { label: 'Plans', href: '/app/dashboard/drais/control/plans', description: 'Plans, prices and subscriptions', permission: 'drais.view' },
      { label: 'Machines', href: '/app/dashboard/drais/control/machines', description: 'Attendance machines', permission: 'drais.view' },
      { label: 'Money', href: '/app/dashboard/drais/control/money', description: 'Payments, balance and withdrawals', permission: 'drais.view' },
      { label: 'Bills', href: '/app/dashboard/drais/control/bills', description: 'Electricity, water, TV, airtime and data', permission: 'drais.view' },
      { label: 'Pay', href: '/app/dashboard/drais/control/pay', description: 'Your pay, and paying staff', permission: 'drais.view' },
      { label: 'Messages', href: '/app/dashboard/drais/control/messages', description: 'SMS given and used', permission: 'drais.view' },
      { label: 'Monitoring', href: '/app/dashboard/drais/control/monitoring', description: 'Problems and incidents', permission: 'drais.view' },
      { label: 'Activity', href: '/app/dashboard/drais/control/activity', description: 'Who did what, locked accounts', permission: 'drais.view' },
      { label: 'Connection', href: '/app/dashboard/drais/connection', description: 'Connect DRAIS and link your account', permission: 'drais.view' },
      { label: 'Integrations', href: '/app/dashboard/integrations', description: 'External system connections', permission: 'integrations.view' },
    ],
  },

  // === ADMIN ===
  {
    label: 'Admin',
    icon: Shield,
    category: 'sections',
    module: 'roles',
    minHierarchy: 3,
    submenu: [
      { label: 'Users', href: '/app/admin/users', description: 'User accounts & roles', permission: 'users.view' },
      { label: 'Roles', href: '/app/admin/roles', description: 'Manage roles & permissions', permission: 'roles.manage' },
      { label: 'Permission Manager', href: '/app/admin/role-permissions', description: 'Toggle role permissions by module', permission: 'roles.manage' },
      { label: 'Access Simulator', href: '/app/admin/access-simulator', description: 'Preview what a role can access', permission: 'roles.manage' },
      { label: 'Authority Inspector', href: '/app/admin/authority-inspector', description: 'Verify authority levels and hierarchy enforcement', permission: 'roles.manage' },
      { label: 'Departments', href: '/app/admin/departments', description: 'Department management', permission: 'departments.view' },
      { label: 'Approvals', href: '/app/admin/approvals', description: 'Pending approval requests', permission: 'approvals.manage' },
      { label: 'Approval Pipeline', href: '/app/approval-pipeline', description: 'Visual approval workflow', permission: 'approvals.manage' },
      { label: 'Backups', href: '/app/admin/backups', description: 'System backups & restore', permission: 'backups.view' },
      // No role has this permission, so only a superadmin sees it. The server checks for superadmin as well.
      { label: 'Database', href: '/app/admin/database', description: 'Run migrations and SQL', permission: 'database.superadmin' },
      { label: 'Audit Logs', href: '/app/admin/audit-logs', description: 'Who changed what, and when', permission: 'audit.view' },
      { label: 'Control Check', href: '/app/admin/control-check', description: 'Who can do too much, and what is not protected', permission: 'audit.view' },
      { label: 'Identity Debug', href: '/app/admin/debug', description: 'User–Staff–Role integrity checker', permission: 'users.view', minHierarchy: 1 },
      { label: 'DRAIS Health',    href: '/app/admin/drais/health', description: 'DRAIS Platform v1 shadow-consumer observability', permission: 'audit.view' },
    ],
  },

  // === ORGANIZATION DOCUMENTS ===
  // Promoted from a nested admin sub-item to its own top-level section
  // because the sidebar only renders one level of submenu. The previous
  // nested submenu was invisible. Children point at the real admin pages
  // (not the thin component wrappers under /app/documents/*).
  {
    label: 'Organization Documents',
    icon: FileText,
    category: 'sections',
    module: 'documents',
    permission: 'documents.view',
    submenu: [
      { label: 'Overview',            href: '/app/admin/documents',           description: 'Document module dashboard',         permission: 'documents.view' },
      { label: 'Templates',           href: '/app/admin/documents/templates', description: 'Manage document templates',        permission: 'documents.manage' },
      { label: 'Generated Documents', href: '/app/admin/documents/generated', description: 'View and manage generated documents', permission: 'documents.view' },
      { label: 'Verification Portal', href: '/app/admin/documents/verify',    description: 'Look up a document verification ID',  permission: 'documents.view' },
      { label: 'Settings',            href: '/app/admin/documents/settings',  description: 'Branding, signatures, stamps',     permission: 'documents.manage' },
    ],
  },

  // === SETTINGS ===
  {
    label: 'Settings',
    icon: Settings,
    category: 'sections',
    // Settings visible to all authenticated users
    submenu: [
      { label: 'General', href: '/app/settings', description: 'Account & preferences' },
      { label: 'Appearance', href: '/app/settings/appearance', icon: Palette, description: 'Colours, styles, background' },
      { label: 'Login Page', href: '/app/settings/login', icon: Palette, description: 'Login design and holiday greetings', permission: 'settings.manage' },
      { label: 'Typography', href: '/app/settings/typography', icon: Type, description: 'Font family, size & weight' },
      { label: 'Active Sessions', href: '/app/settings/sessions', icon: Shield, description: 'Manage logged-in devices' },
      { label: 'Invoice Themes',  href: '/app/settings/invoice-themes', description: 'Colors, fonts, layout for invoices', permission: 'invoices.manage_themes' },
    ],
  },
];

/**
 * Quick access links for mobile bottom navigation
 */
export const quickAccessLinks = [
  { id: 'dashboard', label: 'Dashboard', icon: Home, href: '/app/dashboard', permission: 'dashboard.view' },
  { id: 'systems', label: 'Systems', icon: Monitor, href: '/app/systems', permission: 'systems.view' },
  { id: 'deals', label: 'Deals', icon: Briefcase, href: '/app/deals', permission: 'deals.view' },
  { id: 'finance', label: 'Finance', icon: DollarSign, href: '/app/finance', permission: 'finance.view' },
];

/**
 * Protected routes that require authentication
 */
export const protectedRoutes = ['/app/*'];

/**
 * Settings route
 */
export const settingsRoute = {
  href: '/app/settings',
  label: 'Settings',
};

/**
 * Public routes
 */
export const publicRoutes = ['/login', '/register'];

/**
 * Get all hrefs from menu items recursively
 */
export function getAllHrefs(items = menuItems) {
  const hrefs = [];
  items.forEach((item) => {
    if (item.href) hrefs.push(item.href);
    if (item.submenu) hrefs.push(...getAllHrefs(item.submenu));
  });
  return hrefs;
}

/**
 * Find a menu item by href
 */
export function findMenuItemByHref(href, items = menuItems) {
  for (const item of items) {
    if (item.href === href) return item;
    if (item.submenu) {
      const found = findMenuItemByHref(href, item.submenu);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Check if a route is active
 */
export function isRouteActive(currentPath, menuPath) {
  return currentPath === menuPath;
}

/**
 * Get parent menu items (sections with submenus)
 */
export function getParentMenuItems(items = menuItems) {
  return items.filter((item) => item.submenu && item.submenu.length > 0);
}

/**
 * Get all valid routes (flattened)
 */
export function getAllValidRoutes() {
  const routes = [];
  function traverse(items) {
    items.forEach((item) => {
      if (item.href) routes.push({ path: item.href, label: item.label, protected: item.href.startsWith('/app') });
      if (item.submenu) traverse(item.submenu);
    });
  }
  traverse(menuItems);
  return routes;
}

// ============================================================================
// ROUTE → PERMISSION MAP
// Built from menuItems at module-load time.
// Keys are exact paths; values are permission strings like 'finance.view'.
// ============================================================================

const _routePermissionMap = {};

function _buildMap(items) {
  items.forEach((item) => {
    if (item.href) {
      if (item.permission) {
        _routePermissionMap[item.href] = item.permission;
      } else if (item.module) {
        _routePermissionMap[item.href] = `${item.module}.view`;
      }
    }
    if (item.submenu) _buildMap(item.submenu);
  });
}
_buildMap(menuItems);

/**
 * Return the required permission key for a given path, or null if open to all.
 * Tries exact match first, then walks up path segments.
 *
 * @param {string} path - e.g. '/app/finance/ledger'
 * @returns {string|null} e.g. 'finance.view'
 */
export function getRoutePermission(path) {
  if (_routePermissionMap[path]) return _routePermissionMap[path];

  // Walk up: /app/finance/ledger → /app/finance → /app (stop)
  const parts = path.split('/');
  while (parts.length > 2) {
    parts.pop();
    const parent = parts.join('/');
    if (_routePermissionMap[parent]) return _routePermissionMap[parent];
  }

  return null;
}
