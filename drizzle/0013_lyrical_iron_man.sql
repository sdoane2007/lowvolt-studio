CREATE INDEX `idx_organization_members_user` ON `organization_members` (`user_email`);--> statement-breakpoint
CREATE INDEX `idx_print_photos_print` ON `print_photos` (`print_id`);--> statement-breakpoint
CREATE INDEX `idx_prints_project` ON `prints` (`project_id`);--> statement-breakpoint
CREATE INDEX `idx_project_members_user` ON `project_members` (`user_email`);--> statement-breakpoint
CREATE INDEX `idx_projects_organization` ON `projects` (`organization_id`);--> statement-breakpoint
CREATE INDEX `idx_projects_owner` ON `projects` (`owner_email`);
--> statement-breakpoint
PRAGMA optimize;
