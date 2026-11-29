-- Gifts are for a Christmas or for their person's birthday, in a year. People get a birthday and a budget for each
-- kind of occasion; the one budget there was is their Christmas budget.
ALTER TABLE `people` RENAME COLUMN `budget_cents` TO `christmas_budget_cents`;
--> statement-breakpoint
ALTER TABLE `people` ADD `birthday_budget_cents` integer;
--> statement-breakpoint
ALTER TABLE `people` ADD `birthday` text;
--> statement-breakpoint
ALTER TABLE `gifts` ADD `occasion_kind` text DEFAULT 'christmas' NOT NULL;
--> statement-breakpoint
ALTER TABLE `gifts` ADD `occasion_year` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
-- Every gift so far was for the Christmas it was added before: that year's, or next year's when added after the 25th.
UPDATE `gifts` SET `occasion_year` = CAST(strftime('%Y', `created_at` / 1000, 'unixepoch') AS INTEGER)
  + (strftime('%m-%d', `created_at` / 1000, 'unixepoch') > '12-25');
