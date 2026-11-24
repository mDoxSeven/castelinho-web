CREATE TABLE `order_chat_reads` (
	`order_id` integer NOT NULL,
	`reader_type` text NOT NULL,
	`reader_id` text NOT NULL,
	`last_read_id` integer DEFAULT 0 NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`order_id`, `reader_type`, `reader_id`),
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `order_messages` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer NOT NULL,
	`author_type` text NOT NULL,
	`author_id` text NOT NULL,
	`author_name` text NOT NULL,
	`author_role` text,
	`body` text NOT NULL,
	`client_key` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `order_messages_timeline` ON `order_messages` (`order_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `order_messages_retry` ON `order_messages` (`order_id`,`author_type`,`author_id`,`client_key`);