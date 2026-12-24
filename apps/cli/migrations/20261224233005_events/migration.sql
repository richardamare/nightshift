CREATE TABLE `events` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`kind` text NOT NULL,
	`run_id` integer NOT NULL,
	`at` text NOT NULL,
	`text` text NOT NULL,
	`goal` text,
	CONSTRAINT "known_kind" CHECK(kind IN ('RunCreated', 'MessageAdded'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `one_brief_per_run` ON `events` (`run_id`) WHERE kind = 'RunCreated';