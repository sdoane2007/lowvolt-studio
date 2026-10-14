CREATE TABLE `service_tickets` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`site_id` text,
	`number` text NOT NULL,
	`title` text NOT NULL,
	`problem` text DEFAULT '' NOT NULL,
	`device_label` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`priority` text DEFAULT 'NORMAL' NOT NULL,
	`billing` text DEFAULT 'BILLABLE' NOT NULL,
	`scheduled_date` text,
	`tech_emails_json` text DEFAULT '[]' NOT NULL,
	`resolution` text DEFAULT '' NOT NULL,
	`parts_json` text DEFAULT '[]' NOT NULL,
	`time_json` text DEFAULT '[]' NOT NULL,
	`trip_charge` real,
	`labor_rate` real,
	`return_reason` text DEFAULT '' NOT NULL,
	`return_date` text,
	`return_trips` integer DEFAULT 0 NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`completed_at` integer,
	`signed_at` integer,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`site_id`) REFERENCES `customer_sites`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`email`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_service_tickets_organization` ON `service_tickets` (`organization_id`);--> statement-breakpoint
CREATE INDEX `idx_service_tickets_customer` ON `service_tickets` (`customer_id`);--> statement-breakpoint
CREATE TABLE `ticket_signatures` (
	`id` text PRIMARY KEY NOT NULL,
	`ticket_id` text NOT NULL,
	`signer_name` text NOT NULL,
	`storage_key` text NOT NULL,
	`captured_by` text NOT NULL,
	`signed_at` integer NOT NULL,
	`user_agent` text DEFAULT '' NOT NULL,
	`ip_address` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`ticket_id`) REFERENCES `service_tickets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`captured_by`) REFERENCES `users`(`email`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_ticket_signatures_ticket` ON `ticket_signatures` (`ticket_id`);
