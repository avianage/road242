CREATE TABLE `days` (
	`user_id` integer NOT NULL,
	`date` text NOT NULL,
	`place` text NOT NULL,
	`skipped` text NOT NULL,
	`run_start` integer,
	`is_run_cancelled` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `date`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `food_sources` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`food_id` integer NOT NULL,
	`list` text NOT NULL,
	`slots` text NOT NULL,
	`days` text,
	`most` real NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`food_id`) REFERENCES `foods`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `food_sources_user_list_food` ON `food_sources` (`user_id`,`list`,`food_id`);--> statement-breakpoint
CREATE TABLE `meal_times` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`breakfast` integer NOT NULL,
	`lunch` integer NOT NULL,
	`run` integer NOT NULL,
	`long_run` integer NOT NULL,
	`dinner` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `suggestion_texts` (
	`user_id` integer NOT NULL,
	`key` text NOT NULL,
	`date` text NOT NULL,
	`text` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `key`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `usual_meals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`seed_key` text NOT NULL,
	`position` integer NOT NULL,
	`name` text NOT NULL,
	`slot` text NOT NULL,
	`place` text NOT NULL,
	`days` text,
	`items` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `usual_meals_user_seed` ON `usual_meals` (`user_id`,`seed_key`);--> statement-breakpoint
ALTER TABLE `meals` ADD `slot` text;