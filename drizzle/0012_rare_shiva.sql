CREATE TABLE `project_directories` (
	`id` int AUTO_INCREMENT NOT NULL,
	`projectId` int NOT NULL,
	`path` varchar(240) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `project_directories_id` PRIMARY KEY(`id`),
	CONSTRAINT `project_directories_project_path_unique` UNIQUE(`projectId`,`path`)
);
--> statement-breakpoint
ALTER TABLE `project_files` ADD `revision` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `project_files` ADD CONSTRAINT `project_files_project_path_unique` UNIQUE(`projectId`,`path`);