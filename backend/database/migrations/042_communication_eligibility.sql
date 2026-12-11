CREATE TABLE `communication_recipient_consents` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    administrator_id BIGINT UNSIGNED NULL,
    client_id BIGINT UNSIGNED NULL,
    subscriber_id BIGINT UNSIGNED NULL,

    channel VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    purpose VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    recipient_fingerprint CHAR(64)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    fingerprint_version SMALLINT UNSIGNED NOT NULL DEFAULT 1,

    decision VARCHAR(30)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    source VARCHAR(100) NOT NULL,
    policy_version VARCHAR(50) NOT NULL,

    occurred_at DATETIME(6) NOT NULL,

    created_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),
    UNIQUE KEY (public_id),

    FOREIGN KEY (administrator_id)
        REFERENCES administrators (id) ON DELETE SET NULL,

    FOREIGN KEY (client_id)
        REFERENCES clients (id) ON DELETE SET NULL,

    FOREIGN KEY (subscriber_id)
        REFERENCES newsletter_subscribers (id) ON DELETE SET NULL,

    CHECK (decision IN ('opted_in', 'opted_out')),

    CHECK (channel IN ('email', 'sms', 'in_app')),

    KEY idx_recipient_consent_lookup (
        recipient_fingerprint,
        fingerprint_version,
        channel,
        purpose,
        id
    ),

    KEY idx_recipient_consent_admin (
        administrator_id,
        id
    ),

    KEY idx_recipient_consent_client (
        client_id,
        id
    ),

    KEY idx_recipient_consent_subscriber (
        subscriber_id,
        id
    )

) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_0900_ai_ci;


CREATE TABLE `communication_suppressions` (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    channel VARCHAR(30)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    recipient_fingerprint CHAR(64)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    fingerprint_version SMALLINT UNSIGNED NOT NULL DEFAULT 1,

    suppression_scope VARCHAR(30)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    reason_code VARCHAR(50)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    source VARCHAR(50) NOT NULL,

    is_active TINYINT UNSIGNED NOT NULL DEFAULT 1,

    suppressed_at DATETIME(6) NOT NULL,

    expires_at DATETIME(6) NULL,
    released_at DATETIME(6) NULL,

    created_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    updated_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),
    UNIQUE KEY (public_id),

    UNIQUE KEY uq_communication_suppression (
        channel,
        recipient_fingerprint,
        fingerprint_version,
        suppression_scope,
        reason_code
    ),

    CHECK (channel IN ('email', 'sms', 'in_app')),

    CHECK (suppression_scope IN ('all', 'marketing')),

    CHECK (is_active IN (0, 1)),

    KEY idx_communication_suppression_lookup (
        recipient_fingerprint,
        fingerprint_version,
        channel,
        is_active,
        expires_at
    )

) ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_0900_ai_ci;
