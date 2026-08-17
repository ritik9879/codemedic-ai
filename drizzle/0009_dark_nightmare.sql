ALTER TABLE `workflow_requests` MODIFY COLUMN `status` enum('QUEUED','RUNNING','COMPLETED','FAILED') NOT NULL DEFAULT 'QUEUED';--> statement-breakpoint
ALTER TABLE `workflow_requests` ADD `queuePosition` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `workflow_requests` ADD `errorMessage` text;--> statement-breakpoint
ALTER TABLE `workflow_requests` ADD `startedAt` timestamp;--> statement-breakpoint
ALTER TABLE `workflow_requests` ADD `updatedAt` timestamp DEFAULT (now()) NOT NULL ON UPDATE CURRENT_TIMESTAMP;