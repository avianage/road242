CREATE TABLE `leg_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`date` text NOT NULL,
	`session_id` integer,
	`pain` integer NOT NULL,
	`is_sharp` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `plan_sessions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `leg_entries_user_date` ON `leg_entries` (`user_id`,`date`);--> statement-breakpoint
CREATE TABLE `plan_shifts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`option` text NOT NULL,
	`start_date` text NOT NULL,
	`moved_sessions` text NOT NULL,
	`moved_weeks` text NOT NULL,
	`removed_sessions` text NOT NULL,
	`removed_weeks` text NOT NULL,
	`added_sessions` text NOT NULL,
	`added_week` integer NOT NULL,
	`created_at` integer NOT NULL,
	`undone_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `plan_shifts_user` ON `plan_shifts` (`user_id`);--> statement-breakpoint
CREATE TABLE `races` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `run_logs` (
	`session_id` integer PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`km` real,
	`seconds` integer,
	`effort` integer,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `plan_sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `run_logs_user` ON `run_logs` (`user_id`);--> statement-breakpoint
CREATE TABLE `strength_sets` (
	`user_id` integer NOT NULL,
	`session_id` integer NOT NULL,
	`exercise` text NOT NULL,
	`set` integer NOT NULL,
	PRIMARY KEY(`user_id`, `session_id`, `exercise`, `set`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `plan_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `weight_entries` (
	`user_id` integer NOT NULL,
	`date` text NOT NULL,
	`kg` real NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `date`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
DROP INDEX `plan_weeks_user_start`;--> statement-breakpoint
ALTER TABLE `plan_weeks` ADD `is_repeat` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `plan_weeks` ADD `is_miss_accepted` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `plan_weeks` ADD `removed_at` integer;--> statement-breakpoint
CREATE INDEX `plan_weeks_user_start` ON `plan_weeks` (`user_id`,`start_date`);--> statement-breakpoint
ALTER TABLE `plan_sessions` ADD `skipped_at` integer;--> statement-breakpoint
ALTER TABLE `plan_sessions` ADD `plan_date` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `plan_sessions` ADD `original` text DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE `plan_sessions` ADD `pain_kept_on` text;--> statement-breakpoint
ALTER TABLE `plan_sessions` ADD `is_repeat` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `plan_sessions` ADD `removed_at` integer;--> statement-breakpoint
-- Until now the app could only mark sessions done, so what is stored is still the original plan.
UPDATE `plan_sessions` SET `plan_date` = `date`, `original` = json_object(
	'date', `date`, 'position', `position`, 'kind', `kind`, 'title', `title`, 'km', `km`,
	'isLong', json(iif(`is_long`, 'true', 'false')), 'reps', `reps`, 'repKm', `rep_km`, 'strides', `strides`,
	'strength', `strength`, 'isLight', json(iif(`is_light`, 'true', 'false'))
);
