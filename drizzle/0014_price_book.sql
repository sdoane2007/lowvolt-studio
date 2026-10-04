CREATE TABLE `price_book_items` (
	`id` text PRIMARY KEY NOT NULL,
	`organization_id` text NOT NULL,
	`part_number` text DEFAULT '' NOT NULL,
	`manufacturer` text DEFAULT '' NOT NULL,
	`model` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`category` text DEFAULT '' NOT NULL,
	`vendor` text DEFAULT '' NOT NULL,
	`unit` text DEFAULT 'ea' NOT NULL,
	`unit_cost` real,
	`unit_sell` real,
	`labor_hours` real,
	`takeoff_device` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `users`(`email`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_price_book_items_organization` ON `price_book_items` (`organization_id`);--> statement-breakpoint
ALTER TABLE `organizations` ADD `labor_rate` real;--> statement-breakpoint
ALTER TABLE `organizations` ADD `default_markup_percent` real;