ALTER TABLE `project_proposals` ADD `status` text DEFAULT 'DRAFT' NOT NULL;--> statement-breakpoint
ALTER TABLE `project_proposals` ADD `revision` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `project_proposals` ADD `sent_at` integer;--> statement-breakpoint
ALTER TABLE `project_proposals` ADD `decided_at` integer;--> statement-breakpoint
ALTER TABLE `project_proposals` ADD `pricing_json` text;--> statement-breakpoint
CREATE TABLE `proposal_revisions` (
	`project_id` text NOT NULL,
	`revision` integer NOT NULL,
	`status` text NOT NULL,
	`proposal_json` text NOT NULL,
	`pricing_json` text,
	`sent_at` integer,
	`decided_at` integer,
	`closed_by` text NOT NULL,
	`closed_at` integer NOT NULL,
	PRIMARY KEY(`project_id`, `revision`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`closed_by`) REFERENCES `users`(`email`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `document_counters` (
	`organization_id` text NOT NULL,
	`kind` text NOT NULL,
	`year` integer NOT NULL,
	`value` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`organization_id`, `kind`, `year`),
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade
);
