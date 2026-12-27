CREATE TABLE `auth_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`credential_tag` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `auth_sessions_user` ON `auth_sessions` (`user_id`);--> statement-breakpoint
CREATE TABLE `login_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`address` text NOT NULL,
	`attempted_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `login_attempts_user_time` ON `login_attempts` (`user_id`,`attempted_at`);--> statement-breakpoint
CREATE TABLE `plan_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`seed_key` text NOT NULL,
	`date` text NOT NULL,
	`position` integer NOT NULL,
	`original_text` text NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	`km` real,
	`is_long` integer NOT NULL,
	`reps` integer,
	`rep_km` real,
	`strides` integer,
	`strength` text,
	`is_light` integer NOT NULL,
	`completed_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_sessions_user_seed` ON `plan_sessions` (`user_id`,`seed_key`);--> statement-breakpoint
CREATE INDEX `plan_sessions_user_date` ON `plan_sessions` (`user_id`,`date`);--> statement-breakpoint
CREATE TABLE `plan_weeks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`number` integer NOT NULL,
	`start_date` text NOT NULL,
	`focus` text NOT NULL,
	`km` real NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plan_weeks_user_start` ON `plan_weeks` (`user_id`,`start_date`);--> statement-breakpoint
CREATE TABLE `profiles` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`sex` text NOT NULL,
	`birth_date` text NOT NULL,
	`height_cm` real NOT NULL,
	`weight_kg` real NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `target_settings` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`protein_min_g` integer NOT NULL,
	`protein_max_g` integer NOT NULL,
	`activity_factor` real NOT NULL,
	`rest_day_kcal` integer,
	`fat_percent` integer NOT NULL,
	`fat_percent_long` integer NOT NULL,
	`carbs_g` integer,
	`carbs_long_g` integer,
	`fuel_after_min` integer NOT NULL,
	`fuel_min_g_per_hour` integer NOT NULL,
	`fuel_max_g_per_hour` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `users` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`created_at` integer NOT NULL
);
