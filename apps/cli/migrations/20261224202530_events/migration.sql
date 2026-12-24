CREATE TABLE `events` (
	`seq` integer PRIMARY KEY AUTOINCREMENT,
	`run_id` integer NOT NULL,
	`kind` text NOT NULL,
	`text` text NOT NULL,
	`at` text NOT NULL,
	CONSTRAINT "known_kind" CHECK(kind IN ('run_created', 'message_added'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `one_brief_per_run` ON `events` (`run_id`) WHERE kind = 'run_created';