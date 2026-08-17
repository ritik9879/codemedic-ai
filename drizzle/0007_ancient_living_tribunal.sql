CREATE TABLE `workflow_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`requestKey` varchar(128) NOT NULL,
	`userId` int NOT NULL,
	`sessionId` int NOT NULL,
	`expectedVersion` int NOT NULL,
	`status` enum('RUNNING','COMPLETED','FAILED') NOT NULL DEFAULT 'RUNNING',
	`reportId` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	CONSTRAINT `workflow_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `workflow_requests_requestKey_unique` UNIQUE(`requestKey`)
);
--> statement-breakpoint
ALTER TABLE `repair_sessions` ADD `workflowVersion` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `repair_sessions` ADD `workflowLockToken` varchar(64);--> statement-breakpoint
ALTER TABLE `repair_sessions` ADD `workflowStartedAt` timestamp;