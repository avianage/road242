CREATE TABLE `foods` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`seed_key` text,
	`name` text NOT NULL,
	`aliases` text NOT NULL,
	`unit` text NOT NULL,
	`grams_per_unit` real NOT NULL,
	`is_dry` integer NOT NULL,
	`kcal` real NOT NULL,
	`protein_g` real NOT NULL,
	`carbs_g` real NOT NULL,
	`fat_g` real NOT NULL,
	`edited_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `foods_user_seed` ON `foods` (`user_id`,`seed_key`);--> statement-breakpoint
CREATE TABLE `meal_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`meal_id` integer NOT NULL,
	`position` integer NOT NULL,
	`name` text NOT NULL,
	`quantity` real NOT NULL,
	`unit` text NOT NULL,
	`grams_per_unit` real,
	`kcal` real,
	`protein_g` real,
	`carbs_g` real,
	`fat_g` real,
	`served_quantity` real,
	`confidence` text NOT NULL,
	`question` text,
	`source` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`meal_id`) REFERENCES `meals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `meal_items_user_meal` ON `meal_items` (`user_id`,`meal_id`);--> statement-breakpoint
CREATE TABLE `meals` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`date` text NOT NULL,
	`status` text NOT NULL,
	`step` text NOT NULL,
	`failure` text,
	`checking_since` integer,
	`note` text NOT NULL,
	`photo` text,
	`is_sample` integer NOT NULL,
	`created_at` integer NOT NULL,
	`saved_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`user_id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `meals_user_date` ON `meals` (`user_id`,`date`);