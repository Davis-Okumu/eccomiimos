CREATE TABLE `online_payment_intents` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    `public_id` CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    `payment_id` BIGINT UNSIGNED NOT NULL,
    `invoice_id` BIGINT UNSIGNED NOT NULL,
    `client_id` BIGINT UNSIGNED NOT NULL,

    `method_code` VARCHAR(20)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    `provider_code` VARCHAR(30)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    `provider_environment` VARCHAR(20)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    `idempotency_key` VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    `request_hash` CHAR(64)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    `merchant_reference` VARCHAR(200)
        CHARACTER SET ascii COLLATE ascii_bin NULL,

    `provider_reference` VARCHAR(200)
        CHARACTER SET ascii COLLATE ascii_bin NULL,

    `amount_minor` BIGINT UNSIGNED NOT NULL,

    `currency` CHAR(3) NOT NULL DEFAULT 'KES',

    `status` VARCHAR(30) NOT NULL DEFAULT 'created',

    `checkout_url` VARCHAR(2048) NULL,

    `callback_evidence_json` JSON NULL,

    `verification_evidence_json` JSON NULL,

    `review_reason` VARCHAR(100) NULL,

    `reconciliation_attempts` INT UNSIGNED NOT NULL DEFAULT 0,

    `next_reconciliation_at` DATETIME(6) NULL,

    `last_reconciliation_at` DATETIME(6) NULL,

    `initiated_at` DATETIME(6) NULL,

    `verified_at` DATETIME(6) NULL,

    `settled_at` DATETIME(6) NULL,

    `row_version` BIGINT UNSIGNED NOT NULL DEFAULT 1,

    `created_at` DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    `updated_at` DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`id`),

    UNIQUE KEY `uq_online_payment_public_id` (`public_id`),

    UNIQUE KEY `uq_online_payment_record` (`payment_id`),

    UNIQUE KEY `uq_online_payment_idempotency` (
        `client_id`,
        `idempotency_key`
    ),

    UNIQUE KEY `uq_online_provider_reference` (
        `provider_code`,
        `provider_environment`,
        `provider_reference`
    ),

    KEY `idx_online_invoice_status` (
        `invoice_id`,
        `status`
    ),

    KEY `idx_online_reconciliation` (
        `status`,
        `next_reconciliation_at`
    ),

    FOREIGN KEY (`payment_id`)
        REFERENCES `payments` (`id`)
        ON DELETE RESTRICT,

    FOREIGN KEY (`invoice_id`)
        REFERENCES `invoices` (`id`)
        ON DELETE RESTRICT,

    FOREIGN KEY (`client_id`)
        REFERENCES `clients` (`id`)
        ON DELETE RESTRICT,

    CHECK (`amount_minor` > 0),

    CHECK (`currency` = 'KES'),

    CHECK (`method_code` IN ('mpesa', 'card')),

    CHECK (
        (`method_code` = 'mpesa' AND `provider_code` = 'mpesa')
        OR
        (`method_code` = 'card' AND `provider_code` = 'paystack')
    ),

    CHECK (
        `provider_environment` IN ('sandbox', 'production')
    ),

    CHECK (
        `status` IN (
            'created',
            'initiating',
            'pending',
            'uncertain',
            'verified',
            'review_required',
            'failed'
        )
    )
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
