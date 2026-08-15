CREATE TABLE `execution_runs` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`phase` enum('ORIGINAL','VALIDATION') NOT NULL,
	`stdout` text NOT NULL,
	`stderr` text NOT NULL,
	`exitCode` int,
	`timedOut` int NOT NULL DEFAULT 0,
	`durationMs` int NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `execution_runs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `repair_files` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`path` varchar(240) NOT NULL,
	`language` varchar(32) NOT NULL,
	`content` text NOT NULL,
	`isActive` int NOT NULL DEFAULT 0,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `repair_files_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `repair_results` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`originalError` text NOT NULL,
	`repairedFiles` json NOT NULL,
	`explanation` text NOT NULL,
	`diff` text NOT NULL,
	`validation` json NOT NULL,
	`security` json NOT NULL,
	`recommendations` json NOT NULL,
	`score` int NOT NULL,
	`verdict` enum('PASS','REVIEW','REJECT') NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `repair_results_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `repair_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`title` varchar(160) NOT NULL,
	`language` varchar(32) NOT NULL,
	`verdict` enum('PASS','REVIEW','REJECT'),
	`score` int,
	`status` enum('DRAFT','RUNNING','COMPLETE','FAILED') NOT NULL DEFAULT 'DRAFT',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `repair_sessions_id` PRIMARY KEY(`id`)
);
