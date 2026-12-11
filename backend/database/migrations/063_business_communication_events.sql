-- ECCOMIIMOS
-- Durable business communication event evidence.
--
-- This table is not an external delivery queue.
-- No provider credentials, recipient addresses, rendered
-- message contents or payment credentials are stored here.

CREATE TABLE `business_communication_events` (
    `public_id` CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    `client_id` BIGINT UNSIGNED NOT NULL,

    `event_name` VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    `subject_public_id` CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    `occurrence` VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    `event_key` VARCHAR(512)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    `created_at` DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    `expires_at` DATETIME(6) NOT NULL,

    PRIMARY KEY (`public_id`),

    KEY `idx_business_communication_owner` (
        `client_id`,
        `created_at`
    ),

    KEY `idx_business_communication_expiry` (
        `expires_at`
    ),

    CONSTRAINT `fk_business_communication_client`
        FOREIGN KEY (`client_id`)
        REFERENCES `clients` (`id`)
        ON DELETE RESTRICT,

    CONSTRAINT `chk_business_communication_expiry`
        CHECK (`expires_at` > `created_at`),

    CONSTRAINT `chk_business_communication_event`
        CHECK (`event_name` IN (
            'invoice.issued',
            'appointment.confirmed',
            'quotation.issued',
            'document.shared',
            'project.updated',
            'payment.online_verified'
        ))

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;