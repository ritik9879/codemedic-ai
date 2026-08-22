CREATE TABLE `validation_export_audits` (
	`id` int AUTO_INCREMENT NOT NULL,
	`auditId` varchar(96) NOT NULL,
	`validationRunId` varchar(96) NOT NULL,
	`requesterId` int NOT NULL,
	`projectId` int,
	`format` enum('JSON','PDF') NOT NULL,
	`status` enum('SUCCESS','FAILURE') NOT NULL,
	`errorCode` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `validation_export_audits_id` PRIMARY KEY(`id`),
	CONSTRAINT `validation_export_audits_auditId_unique` UNIQUE(`auditId`)
);
