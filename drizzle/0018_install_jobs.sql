CREATE TABLE `install_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`project_id` text NOT NULL,
	`number` text NOT NULL,
	`status` text DEFAULT 'NOT_SCHEDULED' NOT NULL,
	`scheduled_date` text,
	`tech_emails_json` text DEFAULT '[]' NOT NULL,
	`picked_json` text DEFAULT '{}' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`proposal_revision` integer,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`email`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `install_jobs_project_id_unique` ON `install_jobs` (`project_id`);--> statement-breakpoint
CREATE INDEX `idx_install_jobs_organization` ON `install_jobs` (`organization_id`);
