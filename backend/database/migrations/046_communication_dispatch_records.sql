CREATE TABLE communication_dispatch_records (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    delivery_job_id BIGINT UNSIGNED NOT NULL,

    attempt_number INT UNSIGNED NOT NULL,

    lease_version BIGINT UNSIGNED NOT NULL,

    provider VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    provider_account_key VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    idempotency_key CHAR(64)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    request_fingerprint CHAR(64)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    provider_message_id VARCHAR(255)
        CHARACTER SET ascii COLLATE ascii_bin NULL,

    status VARCHAR(30)
        CHARACTER SET ascii COLLATE ascii_bin
        NOT NULL DEFAULT 'prepared',

    failure_code VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NULL,

    retry_safe TINYINT UNSIGNED NOT NULL DEFAULT 0,

    prepared_at DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    dispatch_started_at DATETIME(6) NULL,
    provider_responded_at DATETIME(6) NULL,
    resolved_at DATETIME(6) NULL,

    created_at DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    updated_at DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_cdr_public_id (public_id),

    UNIQUE KEY uq_cdr_job_attempt (
        delivery_job_id,
        attempt_number
    ),

    UNIQUE KEY uq_cdr_idempotency (
        provider,
        provider_account_key,
        idempotency_key
    ),

    UNIQUE KEY uq_cdr_provider_message (
        provider,
        provider_account_key,
        provider_message_id
    ),

    KEY ix_cdr_reconciliation (
        status,
        updated_at,
        id
    ),

    CONSTRAINT fk_cdr_delivery_job
        FOREIGN KEY (delivery_job_id)
        REFERENCES communication_delivery_jobs (id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_cdr_attempt
        CHECK (attempt_number BETWEEN 1 AND 20),

    CONSTRAINT chk_cdr_status
        CHECK (
            status IN (
                'prepared',
                'dispatching',
                'accepted',
                'delivered',
                'rejected',
                'uncertain',
                'abandoned',
                'failed'
            )
        ),

    CONSTRAINT chk_cdr_retry
        CHECK (
            retry_safe IN (0, 1)
            AND (
                retry_safe = 0
                OR status = 'rejected'
            )
        ),

    CONSTRAINT chk_cdr_dispatch
        CHECK (
            status NOT IN (
                'dispatching',
                'accepted',
                'delivered',
                'uncertain'
            )
            OR dispatch_started_at IS NOT NULL
        )
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
