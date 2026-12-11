CREATE TABLE communication_campaign_progress (
    campaign_snapshot_id BIGINT UNSIGNED NOT NULL,

    last_subscriber_id BIGINT UNSIGNED NOT NULL DEFAULT 0,

    status ENUM(
        'pending',
        'processing',
        'completed',
        'cancelled'
    ) NOT NULL DEFAULT 'pending',

    lease_token CHAR(36) NULL,
    lease_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
    lease_expires_at DATETIME(6) NULL,

    completed_batches BIGINT UNSIGNED NOT NULL DEFAULT 0,

    completed_at DATETIME(6) NULL,

    created_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    updated_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (campaign_snapshot_id),

    KEY idx_campaign_progress_recovery (
        status,
        lease_expires_at
    ),

    CONSTRAINT fk_campaign_progress_snapshot
        FOREIGN KEY (campaign_snapshot_id)
        REFERENCES communication_campaign_snapshots (id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_campaign_progress_lease
        CHECK (
            (
                status = 'processing'
                AND lease_token IS NOT NULL
                AND lease_expires_at IS NOT NULL
            )
            OR
            (
                status <> 'processing'
                AND lease_token IS NULL
                AND lease_expires_at IS NULL
            )
        ),

    CONSTRAINT chk_campaign_progress_completion
        CHECK (
            (
                status IN ('completed', 'cancelled')
                AND completed_at IS NOT NULL
            )
            OR
            (
                status IN ('pending', 'processing')
                AND completed_at IS NULL
            )
        )
) ENGINE=InnoDB;

CREATE TABLE newsletter_dispatch_attempts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,

    outbox_id BIGINT UNSIGNED NOT NULL,

    attempt_number SMALLINT UNSIGNED NOT NULL,

    lease_version BIGINT UNSIGNED NOT NULL,

    idempotency_key CHAR(36) CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,

    provider_name VARCHAR(64) CHARACTER SET ascii
        COLLATE ascii_bin NULL,

    provider_account VARCHAR(100) CHARACTER SET ascii
        COLLATE ascii_bin NULL,

    provider_message_id VARCHAR(191) CHARACTER SET ascii
        COLLATE ascii_bin NULL,

    status ENUM(
        'prepared',
        'dispatching',
        'accepted',
        'delivered',
        'uncertain',
        'failed',
        'abandoned'
    ) NOT NULL DEFAULT 'prepared',

    failure_code VARCHAR(80) CHARACTER SET ascii
        COLLATE ascii_bin NULL,

    started_at DATETIME(6) NULL,
    resolved_at DATETIME(6) NULL,

    created_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    updated_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_newsletter_attempt_public_id (
        public_id
    ),

    UNIQUE KEY uq_newsletter_attempt_number (
        outbox_id,
        attempt_number
    ),

    UNIQUE KEY uq_newsletter_attempt_idempotency (
        idempotency_key
    ),

    UNIQUE KEY uq_newsletter_attempt_provider_message (
        provider_name,
        provider_account,
        provider_message_id
    ),

    KEY idx_newsletter_attempt_status (
        status,
        updated_at
    ),

    CONSTRAINT fk_newsletter_attempt_outbox
        FOREIGN KEY (outbox_id)
        REFERENCES newsletter_delivery_outbox (id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_newsletter_attempt_number
        CHECK (attempt_number > 0),

    CONSTRAINT chk_newsletter_attempt_lease_version
        CHECK (lease_version > 0),

    CONSTRAINT chk_newsletter_attempt_provider
        CHECK (
            (
                provider_name IS NULL
                AND provider_account IS NULL
                AND provider_message_id IS NULL
            )
            OR
            (
                provider_name IS NOT NULL
                AND provider_account IS NOT NULL
            )
        )
) ENGINE=InnoDB;