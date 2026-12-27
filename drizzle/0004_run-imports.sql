CREATE TABLE `run_imports` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`started_at` integer NOT NULL,
	`ended_at` integer NOT NULL,
	`km` real NOT NULL,
	`seconds` integer NOT NULL,
	`format` text NOT NULL,
	`session_id` integer,
	`confirmed_at` integer,
	`did_finish` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `plan_sessions`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `run_imports_user_start` ON `run_imports` (`user_id`,`started_at`);--> statement-breakpoint
ALTER TABLE `run_logs` ADD `km_source` text DEFAULT 'me' NOT NULL;--> statement-breakpoint
ALTER TABLE `run_logs` ADD `seconds_source` text DEFAULT 'me' NOT NULL;