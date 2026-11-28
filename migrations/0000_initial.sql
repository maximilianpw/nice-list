CREATE TABLE `gifts` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`title` text NOT NULL,
	`url` text,
	`site_name` text,
	`image_key` text,
	`price_cents` integer,
	`currency` text NOT NULL,
	`status` text DEFAULT 'to-buy' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `people`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `gifts_person_idx` ON `gifts` (`person_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `people` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`budget_cents` integer,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL
);
