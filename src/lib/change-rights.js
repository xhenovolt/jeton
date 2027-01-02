/**
 * Who may change what, for the screens that used to ask only for a sign-in.
 *
 * Any one of the listed permissions is enough: the same right has had several names over time ("edit", "update",
 * "manage"), and a person who already holds one of them must not lose access. A superadmin needs none.
 * The server routes and the pages read the same list, so a button is never offered to somebody the server will refuse.
 */
export const RIGHTS = {
  products: { add: ['products.create', 'products.manage'], remove: ['products.delete', 'products.manage'] },
  pipeline: {
    add: ['pipeline.create', 'pipeline.manage'],
    change: ['pipeline.update', 'pipeline.manage'],
    remove: ['pipeline.delete', 'pipeline.manage'],
  },
  knowledge: {
    add: ['knowledge.manage'],
    change: ['knowledge.update', 'knowledge.manage'],
    remove: ['knowledge.delete', 'knowledge.manage'],
  },
  systems: { add: ['systems.create', 'systems.edit', 'systems.manage'], change: ['systems.edit', 'systems.update', 'systems.manage'] },
  issueIntelligence: {
    add: ['issue_intelligence.create', 'issue_intelligence.edit'],
    change: ['issue_intelligence.edit', 'bug_tracking.update'],
  },
  bugs: { change: ['bug_tracking.update', 'issue_intelligence.edit'] },
  features: { change: ['feature_requests.update', 'bug_tracking.update'] },
  operations: { view: ['operations.view', 'operations.manage'], add: ['operations.create', 'operations.manage'] },
  events: { add: ['settings.manage'] },
  decisions: {
    view: ['decision_logs.view', 'decision_logs.manage', 'activity_logs.view'],
    add: ['decision_logs.create', 'decision_logs.manage'],
    change: ['decision_logs.edit', 'decision_logs.manage'],
    remove: ['decision_logs.delete', 'decision_logs.manage'],
  },
  proposals: {
    add: ['prospects.create', 'prospects.update', 'prospects.edit', 'prospects.manage'],
    change: ['prospects.update', 'prospects.edit', 'prospects.manage'],
    remove: ['prospects.delete', 'prospects.manage'],
  },
  company: { view: ['users.view', 'settings.view', 'settings.manage'], change: ['settings.manage', 'settings.edit', 'settings.update', 'users.manage'] },
  integrations: { test: ['integrations.create', 'integrations.edit'] },
};

/**
 * The rights above that an older database may not know yet. They are added to the list under Users and Roles, Permission Manager
 * when it is opened (and by migration 1004), so that they can be given to a role. Nobody receives them by this.
 */
export const GRANTABLE = [
  ['products', 'create', 'Add products'],
  ['products', 'delete', 'Delete products'],
  ['pipeline', 'create', 'Add prospects to the sales pipeline'],
  ['pipeline', 'update', 'Move and change entries in the sales pipeline'],
  ['pipeline', 'delete', 'Remove entries from the sales pipeline'],
  ['knowledge', 'manage', 'Manage knowledge base'],
  ['systems', 'edit', 'Edit system records, architecture and tech stack'],
  ['systems', 'manage', 'Manage system plans, issues and changes'],
  ['issue_intelligence', 'create', 'Create root cause analysis or resolution'],
  ['issue_intelligence', 'edit', 'Edit root cause or resolution entries'],
  ['bug_tracking', 'update', 'Change the status of bugs and feature requests'],
  ['operations', 'manage', 'Manage operations'],
  ['decision_logs', 'create', 'Create decision entries'],
  ['decision_logs', 'edit', 'Edit decision entries'],
  ['decision_logs', 'delete', 'Delete decision entries'],
  ['prospects', 'create', 'Create prospects and proposals'],
  ['prospects', 'update', 'Change prospects and proposals'],
  ['prospects', 'delete', 'Delete prospects and proposals'],
  ['settings', 'manage', 'Change company settings'],
];
