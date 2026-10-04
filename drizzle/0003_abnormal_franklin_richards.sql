CREATE TABLE `pending_signups` (
	`email` text PRIMARY KEY NOT NULL,
	`company_name` text NOT NULL,
	`created_at` integer NOT NULL
);
