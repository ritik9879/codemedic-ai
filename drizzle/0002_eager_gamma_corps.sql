CREATE TABLE `llm_repair_history` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`sessionId` int NOT NULL,
	`model` varchar(120) NOT NULL,
	`originalFiles` json NOT NULL,
	`repairedFiles` json NOT NULL,
	`explanation` text NOT NULL,
	`diff` text NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `llm_repair_history_id` PRIMARY KEY(`id`)
);
