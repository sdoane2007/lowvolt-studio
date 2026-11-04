import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  email: text("email").primaryKey(),
  displayName: text("display_name").notNull(),
  createdAt: integer("created_at").notNull(),
  lastSeenAt: integer("last_seen_at").notNull(),
});

export const pendingSignups = sqliteTable("pending_signups", {
  email: text("email").primaryKey(),
  companyName: text("company_name").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const organizations = sqliteTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logoStorageKey: text("logo_storage_key"),
  logoMimeType: text("logo_mime_type"),
  laborRate: real("labor_rate"),
  defaultMarkupPercent: real("default_markup_percent"),
  createdBy: text("created_by").notNull().references(() => users.email),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const organizationMembers = sqliteTable(
  "organization_members",
  {
    organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    userEmail: text("user_email").notNull().references(() => users.email, { onDelete: "cascade" }),
    role: text("role").notNull(),
    addedAt: integer("added_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.userEmail] }), index("idx_organization_members_user").on(table.userEmail)],
);

// Customers of a company workspace. Projects (jobs) are filed under a customer. Customers are archived, never deleted, so job history is kept.
export const customers = sqliteTable("customers", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  contactName: text("contact_name").notNull().default(""),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  address: text("address").notNull().default(""),
  notes: text("notes").notNull().default(""),
  archived: integer("archived", { mode: "boolean" }).notNull().default(false),
  createdBy: text("created_by").notNull().references(() => users.email),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, table => [index("idx_customers_organization").on(table.organizationId)]);

// A customer's service locations. Projects are tied to a site, and later install jobs and service tickets will be too. Archived, never deleted.
export const customerSites = sqliteTable("customer_sites", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  customerId: text("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  name: text("name").notNull().default(""),
  address: text("address").notNull().default(""),
  contactName: text("contact_name").notNull().default(""),
  phone: text("phone").notNull().default(""),
  // Gate codes, access hours, where the panel is.
  notes: text("notes").notNull().default(""),
  archived: integer("archived", { mode: "boolean" }).notNull().default(false),
  createdBy: text("created_by").notNull().references(() => users.email),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, table => [index("idx_customer_sites_customer").on(table.customerId)]);

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  customerId: text("customer_id").references(() => customers.id, { onDelete: "set null" }),
  // The customer site this job is at. siteName and address keep a copy for documents.
  siteId: text("site_id").references(() => customerSites.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  siteName: text("site_name").notNull().default(""),
  address: text("address").notNull().default(""),
  companyName: text("company_name").notNull().default(""),
  status: text("status").notNull().default("ACTIVE"),
  scopeOfWorkJson: text("scope_of_work_json"),
  systemInfoJson: text("system_info_json"),
  ownerEmail: text("owner_email")
    .notNull()
    .references(() => users.email),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, table => [index("idx_projects_organization").on(table.organizationId), index("idx_projects_owner").on(table.ownerEmail), index("idx_projects_customer").on(table.customerId)]);

export const projectMembers = sqliteTable(
  "project_members",
  {
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userEmail: text("user_email")
      .notNull()
      .references(() => users.email, { onDelete: "cascade" }),
    role: text("role").notNull(),
    addedAt: integer("added_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.userEmail] }), index("idx_project_members_user").on(table.userEmail)],
);

export const prints = sqliteTable("prints", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  fileName: text("file_name").notNull(),
  storageKey: text("storage_key").notNull().unique(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  uploadedBy: text("uploaded_by")
    .notNull()
    .references(() => users.email),
  setupJson: text("setup_json").notNull().default('{"rotation":0,"crop":null,"pixelsPerFoot":null,"complete":false}'),
  quotedHours: real("quoted_hours"),
  layoutJson: text("layout_json").notNull().default("[]"),
  scopeOfWorkJson: text("scope_of_work_json"),
  systemInfoJson: text("system_info_json"),
  createdAt: integer("created_at").notNull(),
}, table => [index("idx_prints_project").on(table.projectId)]);

export const printPhotos = sqliteTable("print_photos", {
  pageNumber: integer("page_number").notNull().default(1),
  id: text("id").primaryKey(),
  printId: text("print_id")
    .notNull()
    .references(() => prints.id, { onDelete: "cascade" }),
  projectId: text("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  fileName: text("file_name").notNull(),
  storageKey: text("storage_key").notNull().unique(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  targetDeviceId: text("target_device_id"),
  x: real("x").notNull(),
  y: real("y").notNull(),
  uploadedBy: text("uploaded_by")
    .notNull()
    .references(() => users.email),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, table => [index("idx_print_photos_print").on(table.printId)]);

export const doorPackageTemplates = sqliteTable("door_package_templates", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  templateJson: text("template_json").notNull(),
  createdBy: text("created_by").notNull().references(() => users.email),
  createdAt: integer("created_at").notNull(),
}, table => [index("idx_door_package_templates_organization").on(table.organizationId)]);

export const noteAttachments = sqliteTable("note_attachments", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  printId: text("print_id").notNull().references(() => prints.id, { onDelete: "cascade" }),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  storageKey: text("storage_key").notNull().unique(),
  size: integer("size").notNull(),
  uploadedBy: text("uploaded_by").notNull().references(() => users.email),
  createdAt: integer("created_at").notNull(),
}, table => [index("idx_note_attachments_project_print").on(table.projectId, table.printId)]);

export const priceBookItems = sqliteTable("price_book_items", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  partNumber: text("part_number").notNull().default(""),
  manufacturer: text("manufacturer").notNull().default(""),
  model: text("model").notNull().default(""),
  description: text("description").notNull().default(""),
  category: text("category").notNull().default(""),
  vendor: text("vendor").notNull().default(""),
  unit: text("unit").notNull().default("ea"),
  unitCost: real("unit_cost"),
  unitSell: real("unit_sell"),
  laborHours: real("labor_hours"),
  takeoffDevice: text("takeoff_device").notNull().default(""),
  notes: text("notes").notNull().default(""),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdBy: text("created_by").notNull().references(() => users.email),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, table => [index("idx_price_book_items_organization").on(table.organizationId)]);

// Workspace proposal defaults (company contact block, boilerplate, tax, deposit). Office roles only.
export const proposalSettings = sqliteTable("proposal_settings", {
  organizationId: text("organization_id").primaryKey().references(() => organizations.id, { onDelete: "cascade" }),
  settingsJson: text("settings_json").notNull(),
  updatedBy: text("updated_by").notNull().references(() => users.email),
  updatedAt: integer("updated_at").notNull(),
});

// One customer proposal per project. Line pricing is rebuilt from the live takeoff estimate, so only text and options are stored.
export const projectProposals = sqliteTable("project_proposals", {
  projectId: text("project_id").primaryKey().references(() => projects.id, { onDelete: "cascade" }),
  proposalJson: text("proposal_json").notNull(),
  // DRAFT, SENT, APPROVED, or DECLINED. Only drafts can be edited; a sent proposal changes through a new revision.
  status: text("status").notNull().default("DRAFT"),
  revision: integer("revision").notNull().default(0),
  sentAt: integer("sent_at"),
  decidedAt: integer("decided_at"),
  // Customer pricing frozen when the proposal is sent, so later price book changes do not alter what the customer saw.
  pricingJson: text("pricing_json"),
  // When the nightly cleanup archived this job for going unanswered (or declined) for 30 days. Set once, so a job
  // someone restores is not archived again.
  archivedAt: integer("archived_at"),
  updatedBy: text("updated_by").notNull().references(() => users.email),
  updatedAt: integer("updated_at").notNull(),
});

// The install job for a project (one per project), created when its proposal is approved or started by the office.
// Device progress is not copied here: it is read live from each print's layout so the blueprint and checklist always agree.
export const installJobs = sqliteTable("install_jobs", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  projectId: text("project_id").notNull().unique().references(() => projects.id, { onDelete: "cascade" }),
  number: text("number").notNull(),
  // NOT_SCHEDULED, SCHEDULED, IN_PROGRESS, ON_HOLD, COMPLETE
  status: text("status").notNull().default("NOT_SCHEDULED"),
  scheduledDate: text("scheduled_date"),
  techEmailsJson: text("tech_emails_json").notNull().default("[]"),
  // Pick list: which parts have been pulled for the job, keyed by parts-report row.
  pickedJson: text("picked_json").notNull().default("{}"),
  notes: text("notes").notNull().default(""),
  proposalRevision: integer("proposal_revision"),
  createdBy: text("created_by").notNull().references(() => users.email),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  completedAt: integer("completed_at"),
}, table => [index("idx_install_jobs_organization").on(table.organizationId)]);

// Service calls. They stand alone under a customer and site and never need a project.
export const serviceTickets = sqliteTable("service_tickets", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  customerId: text("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  siteId: text("site_id").references(() => customerSites.id, { onDelete: "set null" }),
  number: text("number").notNull(),
  title: text("title").notNull(),
  problem: text("problem").notNull().default(""),
  // The device on the prints this call is about (its ID, such as CAM-12), if any.
  deviceLabel: text("device_label").notNull().default(""),
  // OPEN, SCHEDULED, IN_PROGRESS, RETURN_TRIP, COMPLETED
  status: text("status").notNull().default("OPEN"),
  priority: text("priority").notNull().default("NORMAL"),
  billing: text("billing").notNull().default("BILLABLE"),
  scheduledDate: text("scheduled_date"),
  techEmailsJson: text("tech_emails_json").notNull().default("[]"),
  resolution: text("resolution").notNull().default(""),
  partsJson: text("parts_json").notNull().default("[]"),
  timeJson: text("time_json").notNull().default("[]"),
  tripCharge: real("trip_charge"),
  // Labor rate when the ticket was opened, so later rate changes do not reprice old calls.
  laborRate: real("labor_rate"),
  returnReason: text("return_reason").notNull().default(""),
  returnDate: text("return_date"),
  returnTrips: integer("return_trips").notNull().default(0),
  createdBy: text("created_by").notNull().references(() => users.email),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  completedAt: integer("completed_at"),
  // Set when the customer signs; a signed ticket is a record and is locked.
  signedAt: integer("signed_at"),
}, table => [index("idx_service_tickets_organization").on(table.organizationId), index("idx_service_tickets_customer").on(table.customerId)]);

// Technician time on an install job (project) or a service call. A running timer has no ended_at yet.
export const timeEntries = sqliteTable("time_entries", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userEmail: text("user_email").notNull().references(() => users.email),
  // INSTALL (projectId set) or SERVICE (ticketId set)
  jobType: text("job_type").notNull(),
  projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
  ticketId: text("ticket_id").references(() => serviceTickets.id, { onDelete: "cascade" }),
  customerId: text("customer_id").references(() => customers.id, { onDelete: "set null" }),
  startedAt: integer("started_at").notNull(),
  endedAt: integer("ended_at"),
  minutes: integer("minutes").notNull().default(0),
  note: text("note").notNull().default(""),
  billable: integer("billable", { mode: "boolean" }).notNull().default(false),
  // REGULAR, OVERTIME (time and a half), or DOUBLE (double time), for payroll.
  payType: text("pay_type").notNull().default("REGULAR"),
  // PENDING until the office approves the week; approved time is locked and ready for payroll and QuickBooks.
  status: text("status").notNull().default("PENDING"),
  approvedBy: text("approved_by"),
  approvedAt: integer("approved_at"),
  exportedAt: integer("exported_at"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, table => [index("idx_time_entries_org_start").on(table.organizationId, table.startedAt), index("idx_time_entries_user").on(table.userEmail), index("idx_time_entries_ticket").on(table.ticketId), index("idx_time_entries_project").on(table.projectId)]);

// Private links sent to customers (only a hash of the token is stored). Proposal links show one revision and allow online approval.
export const shareLinks = sqliteTable("share_links", {
  tokenHash: text("token_hash").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
  revision: integer("revision"),
  recipient: text("recipient").notNull().default(""),
  createdBy: text("created_by").notNull().references(() => users.email),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
  viewedAt: integer("viewed_at"),
  revokedAt: integer("revoked_at"),
}, table => [index("idx_share_links_project").on(table.projectId)]);

// A customer's online approval of a proposal revision, with their signature image in file storage.
export const proposalApprovals = sqliteTable("proposal_approvals", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  signerName: text("signer_name").notNull(),
  signerTitle: text("signer_title").notNull().default(""),
  storageKey: text("storage_key").notNull(),
  signedAt: integer("signed_at").notNull(),
  ipAddress: text("ip_address").notNull().default(""),
  userAgent: text("user_agent").notNull().default(""),
  tokenHash: text("token_hash").notNull(),
}, table => [index("idx_proposal_approvals_project").on(table.projectId)]);

// Every email the app sends, for the history shown on proposals and tickets.
export const emailSends = sqliteTable("email_sends", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  projectId: text("project_id").references(() => projects.id, { onDelete: "cascade" }),
  ticketId: text("ticket_id").references(() => serviceTickets.id, { onDelete: "cascade" }),
  recipients: text("recipients").notNull(),
  subject: text("subject").notNull(),
  resendId: text("resend_id"),
  sentBy: text("sent_by"),
  createdAt: integer("created_at").notNull(),
}, table => [index("idx_email_sends_project").on(table.projectId), index("idx_email_sends_ticket").on(table.ticketId)]);

// Customer sign-off on a completed service ticket. The signature image lives in file storage.
export const ticketSignatures = sqliteTable("ticket_signatures", {
  id: text("id").primaryKey(),
  ticketId: text("ticket_id").notNull().references(() => serviceTickets.id, { onDelete: "cascade" }),
  signerName: text("signer_name").notNull(),
  storageKey: text("storage_key").notNull(),
  capturedBy: text("captured_by").notNull().references(() => users.email),
  signedAt: integer("signed_at").notNull(),
  userAgent: text("user_agent").notNull().default(""),
  ipAddress: text("ip_address").notNull().default(""),
}, table => [index("idx_ticket_signatures_ticket").on(table.ticketId)]);

// Earlier revisions of a proposal, archived when a new revision is started.
export const proposalRevisions = sqliteTable(
  "proposal_revisions",
  {
    projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    status: text("status").notNull(),
    proposalJson: text("proposal_json").notNull(),
    pricingJson: text("pricing_json"),
    sentAt: integer("sent_at"),
    decidedAt: integer("decided_at"),
    closedBy: text("closed_by").notNull().references(() => users.email),
    closedAt: integer("closed_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.projectId, table.revision] })],
);

// Sequential document numbers per workspace, kind (P = proposal, I = install, S = service), and year.
export const documentCounters = sqliteTable(
  "document_counters",
  {
    organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    year: integer("year").notNull(),
    value: integer("value").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.kind, table.year] })],
);

export const networkPlans = sqliteTable("network_plans", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  designJson: text("design_json").notNull(),
  createdBy: text("created_by").notNull().references(() => users.email),
  createdAt: integer("created_at").notNull(),
  updatedBy: text("updated_by").notNull().references(() => users.email),
  updatedAt: integer("updated_at").notNull(),
}, table => [index("idx_network_plans_project").on(table.projectId)]);
