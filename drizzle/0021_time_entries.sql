CREATE TABLE `time_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`user_email` text NOT NULL,
	`job_type` text NOT NULL,
	`project_id` text,
	`ticket_id` text,
	`customer_id` text,
	`started_at` integer NOT NULL,
	`ended_at` integer,
	`minutes` integer DEFAULT 0 NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`billable` integer DEFAULT false NOT NULL,
	`pay_type` text DEFAULT 'REGULAR' NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`approved_by` text,
	`approved_at` integer,
	`exported_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_email`) REFERENCES `users`(`email`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`ticket_id`) REFERENCES `service_tickets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `idx_time_entries_org_start` ON `time_entries` (`organization_id`,`started_at`);--> statement-breakpoint
CREATE INDEX `idx_time_entries_user` ON `time_entries` (`user_email`);--> statement-breakpoint
CREATE INDEX `idx_time_entries_ticket` ON `time_entries` (`ticket_id`);--> statement-breakpoint
CREATE INDEX `idx_time_entries_project` ON `time_entries` (`project_id`);
