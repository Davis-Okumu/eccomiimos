CREATE TABLE commercial_authorization_proofs (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,

    token_hash CHAR(64)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,

    administrator_id BIGINT UNSIGNED NOT NULL,

    session_id BIGINT UNSIGNED NOT NULL,

    session_binding_hash CHAR(64)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,

    operation VARCHAR(80)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,

    resource_public_id CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,

    resource_version BIGINT UNSIGNED NOT NULL,

    intent_hash CHAR(64)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,

    issued_at DATETIME(6) NOT NULL,

    expires_at DATETIME(6) NOT NULL,

    consumed_at DATETIME(6) NULL,

    revoked_at DATETIME(6) NULL,

    issuance_request_id CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NULL,

    consumption_request_id CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NULL,

    created_at DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_commercial_proof_public_id (
        public_id
    ),

    UNIQUE KEY uq_commercial_proof_token_hash (
        token_hash
    ),

    KEY idx_commercial_proof_administrator (
        administrator_id,
        session_id,
        expires_at
    ),

    KEY idx_commercial_proof_resource (
        resource_public_id,
        operation,
        resource_version
    ),

    KEY idx_commercial_proof_expiration (
        expires_at,
        consumed_at,
        revoked_at
    ),

    CONSTRAINT chk_commercial_proof_version
        CHECK (resource_version > 0),

    CONSTRAINT chk_commercial_proof_expiration
        CHECK (expires_at > issued_at),

    CONSTRAINT chk_commercial_proof_consumption
        CHECK (
            consumed_at IS NULL
            OR (
                consumed_at >= issued_at
                AND consumed_at < expires_at
            )
        ),

    CONSTRAINT chk_commercial_proof_revocation
        CHECK (
            revoked_at IS NULL
            OR revoked_at >= issued_at
        ),

    CONSTRAINT chk_commercial_proof_terminal
        CHECK (
            consumed_at IS NULL
            OR revoked_at IS NULL
        ),

    CONSTRAINT chk_commercial_proof_operation
        CHECK (
            operation IN (
                'reservation.confirm',
                'reservation.release',
                'sale.create',
                'sale.complete',
                'sale.cancel',
                'deposit.allocate',
                'deposit.transfer',
                'installment.allocate',
                'allocation.reverse'
            )
        )
) ENGINE=InnoDB;
