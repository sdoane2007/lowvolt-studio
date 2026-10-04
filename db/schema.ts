import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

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

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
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
}, table => [index("idx_projects_organization").on(table.organizationId), index("idx_projects_owner").on(table.ownerEmail)]);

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

export const customers = sqliteTable("customers", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  contactName: text("contact_name").notNull().default(""),
  email: text("email").notNull().default(""),
  phone: text("phone").notNull().default(""),
  address: text("address").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdBy: text("created_by").notNull().references(() => users.email),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, table => [index("idx_customers_organization").on(table.organizationId)]);

export const proposals = sqliteTable("proposals", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  number: integer("number").notNull(),
  projectId: text("project_id").references(() => projects.id, { onDelete: "set null" }),
  customerId: text("customer_id").references(() => customers.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  status: text("status").notNull().default("DRAFT"),
  contentJson: text("content_json").notNull(),
  total: real("total").notNull().default(0),
  validUntil: text("valid_until"),
  statusChangedAt: integer("status_changed_at"),
  createdBy: text("created_by").notNull().references(() => users.email),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, table => [uniqueIndex("idx_proposals_organization_number").on(table.organizationId, table.number), index("idx_proposals_project").on(table.projectId)]);
