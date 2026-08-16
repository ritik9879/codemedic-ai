CREATE TABLE `project_recovery` (
	`id` int AUTO_INCREMENT NOT NULL,
	`projectId` int NOT NULL,
	`userId` int NOT NULL,
	`snapshot` json NOT NULL,
	`reason` enum('browser-crash','session-recovery','autosave') NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`recoveredAt` timestamp,
	CONSTRAINT `project_recovery_id` PRIMARY KEY(`id`)
);
