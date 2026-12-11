CREATE TABLE communication_delivery_jobs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    message_id BIGINT UNSIGNED NOT NULL,

    channel VARCHAR(30)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    status VARCHAR(30)
        CHARACTER SET ascii COLLATE ascii_bin
        NOT NULL DEFAULT 'pending',

    priority SMALLINT UNSIGNED NOT NULL DEFAULT 100,

    attempt_count INT UNSIGNED NOT NULL DEFAULT 0,
    max_attempts INT UNSIGNED NOT NULL DEFAULT 5,

    available_at DATETIME(6) NOT NULL,
    expires_at DATETIME(6) NOT NULL,

    lease_owner VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NULL,

    lease_token CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NULL,

    lease_version BIGINT UNSIGNED NOT NULL DEFAULT 0,

    leased_at DATETIME(6) NULL,
    lease_expires_at DATETIME(6) NULL,

    dispatch_started_at DATETIME(6) NULL,
    accepted_at DATETIME(6) NULL,
    delivered_at DATETIME(6) NULL,
    completed_at DATETIME(6) NULL,

    last_failure_code VARCHAR(100)
        CHARACTER SET ascii COLLATE ascii_bin NULL,

    created_at DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    updated_at DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_cdj_public_id (public_id),
    UNIQUE KEY uq_cdj_message (message_id),
    UNIQUE KEY uq_cdj_lease_token (lease_token),

    KEY ix_cdj_claim (
        status,
        available_at,
        priority,
        id
    ),

    KEY ix_cdj_lease_recovery (
        status,
        lease_expires_at,
        id
    ),

    KEY ix_cdj_expiry (
        status,
        expires_at,
        id
    ),

    CONSTRAINT fk_cdj_message
        FOREIGN KEY (message_id)
        REFERENCES communication_messages (id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_cdj_channel
        CHECK (channel IN ('email', 'sms')),

    CONSTRAINT chk_cdj_status
        CHECK (
            status IN (
                'pending',
                'leased',
                'dispatching',
                'retry_wait',
                'accepted',
                'delivered',
                'uncertain',
                'failed',
                'cancelled',
                'expired'
            )
        ),

    CONSTRAINT chk_cdj_attempts
        CHECK (
            max_attempts BETWEEN 1 AND 20
            AND attempt_count <= max_attempts
        ),

    CONSTRAINT chk_cdj_validity
        CHECK (expires_at > created_at),

    CONSTRAINT chk_cdj_lease
        CHECK (
            (
                status IN ('leased', 'dispatching')
                AND lease_owner IS NOT NULL
                AND lease_token IS NOT NULL
                AND leased_at IS NOT NULL
                AND lease_expires_at IS NOT NULL
                AND lease_expires_at > leased_at
            )
            OR
            (
                status NOT IN ('leased', 'dispatching')
                AND lease_owner IS NULL
                AND lease_token IS NULL
                AND leased_at IS NULL
                AND lease_expires_at IS NULL
            )
        ),

    CONSTRAINT chk_cdj_dispatch
        CHECK (
            status <> 'dispatching'
            OR dispatch_started_at IS NOT NULL
        ),

    CONSTRAINT chk_cdj_terminal
        CHECK (
            (
                status IN (
                    'delivered',
                    'failed',
                    'cancelled',
                    'expired'
                )
                AND completed_at IS NOT NULL
            )
            OR
            (
                status NOT IN (
                    'delivered',
                    'failed',
                    'cancelled',
                    'expired'
                )
                AND completed_at IS NULL
            )
        )
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
