ALTER TABLE `workflow_runs` ADD `reportVersion` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `workflow_runs` ADD `reportHash` varchar(64) NOT NULL;