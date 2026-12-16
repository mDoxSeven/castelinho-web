ALTER TABLE `orders` ADD `delivery_payment_confirmed` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `cash_tendered` integer;