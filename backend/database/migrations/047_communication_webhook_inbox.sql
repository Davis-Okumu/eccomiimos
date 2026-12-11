CREATE TABLE communication_webhook_inbox (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    provider VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    provider_account_key VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    provider_event_id VARCHAR(255)
        CHARACTER SET ascii COLLATE ascii_bin NULL,

    deduplication_key CHAR(64)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    payload_hash CHAR(64)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    event_type VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    provider_message_id VARCHAR(255)
        CHARACTER SET ascii COLLATE ascii_bin NULL,

    dispatch_record_id BIGINT UNSIGNED NULL,

    sanitized_payload JSON NULL,

    status VARCHAR(30)
        CHARACTER SET ascii COLLATE ascii_bin
        NOT NULL DEFAULT 'pending',

    processing_attempts INT UNSIGNED NOT NULL DEFAULT 0,

    available_at DATETIME(6) NOT NULL,

    lease_token CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NULL,

    lease_version BIGINT UNSIGNED NOT NULL DEFAULT 0,

    lease_expires_at DATETIME(6) NULL,

    occurred_at DATETIME(6) NULL,
    authenticated_at DATETIME(6) NOT NULL,
    processed_at DATETIME(6) NULL,

    failure_code VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NULL,

    created_at DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    updated_at DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_cwi_public_id (public_id),

    UNIQUE KEY uq_cwi_deduplication (
        provider,
        provider_account_key,
        deduplication_key
    ),

    UNIQUE KEY uq_cwi_provider_event (
        provider,
        provider_account_key,
        provider_event_id
    ),

    UNIQUE KEY uq_cwi_lease_token (lease_token),

    KEY ix_cwi_processing (
        status,
        available_at,
        id
    ),

    KEY ix_cwi_lease_recovery (
        status,
        lease_expires_at,
        id
    ),

    KEY ix_cwi_provider_message (
        provider,
        provider_account_key,
        provider_message_id
    ),

    CONSTRAINT fk_cwi_dispatch_record
        FOREIGN KEY (dispatch_record_id)
        REFERENCES communication_dispatch_records (id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_cwi_status
        CHECK (
            status IN (
                'pending',
                'processing',
                'retry_wait',
                'processed',
                'ignored',
                'quarantined',
                'failed'
            )
        ),

    CONSTRAINT chk_cwi_lease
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
        )
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
