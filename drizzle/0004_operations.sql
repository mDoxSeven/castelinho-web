CREATE TABLE `print_jobs` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` integer,
	`kind` text NOT NULL,
	`automatic_key` text,
	`printer` text NOT NULL,
	`width` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `print_jobs_automatic_key_unique` ON `print_jobs` (`automatic_key`);--> statement-breakpoint
CREATE INDEX `print_jobs_queue` ON `print_jobs` (`status`,`created_at`);--> statement-breakpoint
ALTER TABLE `staff_members` ADD `permissions` text;