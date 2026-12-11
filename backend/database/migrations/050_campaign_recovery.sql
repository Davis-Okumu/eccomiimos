-- ECCOMIIMOS
-- Migration 050: persistent campaign recovery coordination.
-- Database execution remains deferred.

CREATE TABLE `communication_campaign_recovery` (
    `campaign_id` BIGINT UNSIGNED NOT NULL,

    `cursor_id` BIGINT UNSIGNED NOT NULL DEFAULT 0,

    `status` ENUM(
        'idle',
        'running',
        'paused',
        'completed'
    ) NOT NULL DEFAULT 'idle',

    `lease_token` CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NULL,

    `lease_version` BIGINT UNSIGNED
        NOT NULL DEFAULT 0,

    `lease_expires_at` DATETIME(6) NULL,

    `next_recovery_at` DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    `consecutive_failures` INT UNSIGNED
        NOT NULL DEFAULT 0,

    `completed_sweeps` BIGINT UNSIGNED
        NOT NULL DEFAULT 0,

    `last_recovery_at` DATETIME(6) NULL,

    `last_failure_code` VARCHAR(80)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NULL,

    `completed_at` DATETIME(6) NULL,

    `created_at` DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    `updated_at` DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`campaign_id`),

    KEY `idx_campaign_recovery_due` (
        `status`,
        `next_recovery_at`,
        `campaign_id`
    ),

    KEY `idx_campaign_recovery_lease` (
        `status`,
        `lease_expires_at`,
        `campaign_id`
    ),

    CONSTRAINT `fk_campaign_recovery_campaign`
        FOREIGN KEY (`campaign_id`)
        REFERENCES `communication_campaigns` (`id`)
        ON DELETE RESTRICT
        ON UPDATE RESTRICT,

    CONSTRAINT `chk_campaign_recovery_lease`
        CHECK (
            (
                `status` = 'running'
                AND `lease_token` IS NOT NULL
                AND `lease_expires_at` IS NOT NULL
            )
            OR
            (
                `status` <> 'running'
                AND `lease_token` IS NULL
                AND `lease_expires_at` IS NULL
            )
        ),

    CONSTRAINT `chk_campaign_recovery_completion`
        CHECK (
            (
                `status` = 'completed'
                AND `completed_at` IS NOT NULL
            )
            OR
            (
                `status` <> 'completed'
                AND `completed_at` IS NULL
            )
        )
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
