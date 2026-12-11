CREATE TABLE `property_offer_negotiations` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    `offer_id` BIGINT UNSIGNED NOT NULL,
    `sequence_number` INT UNSIGNED NOT NULL,
    `proposed_by_admin_id` BIGINT UNSIGNED NOT NULL,
    `amount` DECIMAL(19,4) NOT NULL,
    `currency` CHAR(3) NOT NULL,
    `message` TEXT NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'pending',
    `expires_at` DATETIME(6) NOT NULL,
    `responded_at` DATETIME(6) NULL,
    `responded_by_client_id` BIGINT UNSIGNED NULL,
    `withdrawn_by_admin_id` BIGINT UNSIGNED NULL,
    `row_version` BIGINT UNSIGNED NOT NULL DEFAULT 1,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`id`),
    UNIQUE KEY (`public_id`),
    UNIQUE KEY (`offer_id`, `sequence_number`),
    KEY (`offer_id`, `status`),
    KEY (`status`, `expires_at`),

    FOREIGN KEY (`offer_id`)
        REFERENCES `property_offers` (`id`) ON DELETE RESTRICT,

    FOREIGN KEY (`proposed_by_admin_id`)
        REFERENCES `administrators` (`id`) ON DELETE RESTRICT,

    FOREIGN KEY (`responded_by_client_id`)
        REFERENCES `clients` (`id`) ON DELETE RESTRICT,

    FOREIGN KEY (`withdrawn_by_admin_id`)
        REFERENCES `administrators` (`id`) ON DELETE RESTRICT,

    CHECK (`amount` > 0),
    CHECK (`sequence_number` > 0),
    CHECK (`status` IN (
        'pending',
        'accepted',
        'rejected',
        'withdrawn',
        'expired',
        'superseded'
    ))
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
