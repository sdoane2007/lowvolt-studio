-- Customers were added to db/schema.ts (commit 157d412) without a migration, and this migration was the first to
-- depend on them, so a fresh database failed here with "no such table: customers". Databases that already applied
-- this migration never re-run it, so adding these statements only repairs new databases and backup restores.
CREATE TABLE IF NOT EXISTS `customers` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`name` text NOT NULL,
	`contact_name` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`email`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_customers_organization` ON `customers` (`organization_id`);--> statement-breakpoint
ALTER TABLE `projects` ADD `customer_id` text REFERENCES customers(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_projects_customer` ON `projects` (`customer_id`);--> statement-breakpoint
CREATE TABLE `customer_sites` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`contact_name` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`archived` integer DEFAULT false NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`email`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_customer_sites_customer` ON `customer_sites` (`customer_id`);--> statement-breakpoint
ALTER TABLE `projects` ADD `site_id` text REFERENCES customer_sites(id) ON DELETE set null;--> statement-breakpoint
-- Backfill: one site per distinct site name + address among each customer's existing projects.
-- With max(), SQLite takes the bare columns from the most recently updated project, so its spelling wins.
INSERT INTO `customer_sites` (`id`, `organization_id`, `customer_id`, `name`, `address`, `contact_name`, `phone`, `notes`, `archived`, `created_by`, `created_at`, `updated_at`)
SELECT lower(hex(randomblob(16))), c.`organization_id`, p.`customer_id`, trim(p.`site_name`), trim(p.`address`), '', '', '', 0, p.`owner_email`, min(p.`created_at`), max(p.`updated_at`)
FROM `projects` p INNER JOIN `customers` c ON c.`id` = p.`customer_id`
WHERE trim(p.`site_name`) <> '' OR trim(p.`address`) <> ''
GROUP BY p.`customer_id`, lower(trim(p.`site_name`)), lower(trim(p.`address`));--> statement-breakpoint
UPDATE `projects` SET `site_id` = (
	SELECT s.`id` FROM `customer_sites` s
	WHERE s.`customer_id` = `projects`.`customer_id` AND lower(s.`name`) = lower(trim(`projects`.`site_name`)) AND lower(s.`address`) = lower(trim(`projects`.`address`))
	LIMIT 1
) WHERE `customer_id` IS NOT NULL;
