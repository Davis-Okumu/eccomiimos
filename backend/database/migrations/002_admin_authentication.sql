CREATE TABLE admin_sessions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    administrator_id BIGINT UNSIGNED NOT NULL,
    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    csrf_token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ip_address VARBINARY(16) NULL,
    user_agent VARCHAR(512) NULL,
    authenticated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    mfa_verified_at DATETIME(6) NULL,
    last_activity_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    expires_at DATETIME(6) NOT NULL,
    revoked_at DATETIME(6) NULL,
    revocation_reason VARCHAR(100) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),
    UNIQUE KEY uq_admin_sessions_public_id (public_id),
    UNIQUE KEY uq_admin_sessions_token_hash (token_hash),

    KEY idx_admin_sessions_owner (
        administrator_id,
        revoked_at,
        expires_at
    ),

    KEY idx_admin_sessions_expiry (
        expires_at,
        revoked_at
    ),

    CONSTRAINT fk_admin_sessions_owner
        FOREIGN KEY (administrator_id)
        REFERENCES administrators (id)
        ON DELETE CASCADE,

    CONSTRAINT chk_admin_sessions_expiry
        CHECK (expires_at > created_at)

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


CREATE TABLE admin_auth_codes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    administrator_id BIGINT UNSIGNED NOT NULL,

    purpose ENUM(
        'email_verification',
        'login_verification',
        'mfa_verification',
        'email_change',
        'phone_verification'
    ) NOT NULL,

    code_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    destination VARCHAR(254) NULL,

    attempt_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    max_attempts SMALLINT UNSIGNED NOT NULL DEFAULT 5,

    expires_at DATETIME(6) NOT NULL,
    consumed_at DATETIME(6) NULL,
    invalidated_at DATETIME(6) NULL,

    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_admin_auth_codes_public_id (
        public_id
    ),

    KEY idx_admin_auth_codes_owner (
        administrator_id,
        purpose,
        created_at
    ),

    KEY idx_admin_auth_codes_expiry (
        expires_at
    ),

    CONSTRAINT fk_admin_auth_codes_owner
        FOREIGN KEY (administrator_id)
        REFERENCES administrators (id)
        ON DELETE CASCADE,

    CONSTRAINT chk_admin_auth_codes_attempts
        CHECK (
            max_attempts > 0
            AND attempt_count <= max_attempts
        ),

    CONSTRAINT chk_admin_auth_codes_expiry
        CHECK (expires_at > created_at)

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


CREATE TABLE admin_password_resets (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    administrator_id BIGINT UNSIGNED NOT NULL,

    token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    requested_ip VARBINARY(16) NULL,
    expires_at DATETIME(6) NOT NULL,
    consumed_at DATETIME(6) NULL,
    invalidated_at DATETIME(6) NULL,

    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_admin_password_resets_public_id (
        public_id
    ),

    UNIQUE KEY uq_admin_password_resets_token (
        token_hash
    ),

    KEY idx_admin_password_resets_owner (
        administrator_id,
        created_at
    ),

    KEY idx_admin_password_resets_expiry (
        expires_at
    ),

    CONSTRAINT fk_admin_password_resets_owner
        FOREIGN KEY (administrator_id)
        REFERENCES administrators (id)
        ON DELETE CASCADE,

    CONSTRAINT chk_admin_password_resets_expiry
        CHECK (expires_at > created_at)

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


CREATE TABLE admin_mfa_methods (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    administrator_id BIGINT UNSIGNED NOT NULL,

    method_type ENUM(
        'totp'
    ) NOT NULL DEFAULT 'totp',

    label VARCHAR(100) NULL,
    encrypted_secret TEXT NOT NULL,
    encryption_key_version SMALLINT UNSIGNED NOT NULL DEFAULT 1,

    is_enabled TINYINT UNSIGNED NOT NULL DEFAULT 0,
    verified_at DATETIME(6) NULL,
    last_used_at DATETIME(6) NULL,
    last_used_counter BIGINT UNSIGNED NULL,
    disabled_at DATETIME(6) NULL,

    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    updated_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_admin_mfa_public_id (
        public_id
    ),

    UNIQUE KEY uq_admin_mfa_owner_type (
        administrator_id,
        method_type
    ),

    CONSTRAINT fk_admin_mfa_owner
        FOREIGN KEY (administrator_id)
        REFERENCES administrators (id)
        ON DELETE CASCADE,

    CONSTRAINT chk_admin_mfa_enabled
        CHECK (
            is_enabled IN (0, 1)
            AND (
                is_enabled = 0
                OR verified_at IS NOT NULL
            )
        )

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


CREATE TABLE admin_mfa_recovery_codes (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    administrator_id BIGINT UNSIGNED NOT NULL,

    code_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    batch_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    consumed_at DATETIME(6) NULL,
    invalidated_at DATETIME(6) NULL,

    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_admin_recovery_owner_hash (
        administrator_id,
        code_hash
    ),

    KEY idx_admin_recovery_batch (
        administrator_id,
        batch_id
    ),

    CONSTRAINT fk_admin_recovery_owner
        FOREIGN KEY (administrator_id)
        REFERENCES administrators (id)
        ON DELETE CASCADE

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


CREATE TABLE admin_login_attempts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    administrator_id BIGINT UNSIGNED NULL,

    identifier_hash CHAR(64)
        CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,

    ip_address VARBINARY(16) NULL,
    user_agent VARCHAR(512) NULL,

    outcome ENUM(
        'success',
        'failure',
        'denied',
        'mfa_required'
    ) NOT NULL,

    failure_code VARCHAR(100) NULL,

    request_id CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin NULL,

    attempted_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    KEY idx_admin_attempts_identifier (
        identifier_hash,
        attempted_at
    ),

    KEY idx_admin_attempts_owner (
        administrator_id,
        attempted_at
    ),

    KEY idx_admin_attempts_ip (
        ip_address,
        attempted_at
    ),

    KEY idx_admin_attempts_retention (
        attempted_at
    ),

    CONSTRAINT fk_admin_attempts_owner
        FOREIGN KEY (administrator_id)
        REFERENCES administrators (id)
        ON DELETE SET NULL

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


CREATE TABLE admin_password_history (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    administrator_id BIGINT UNSIGNED NOT NULL,

    password_hash VARCHAR(255)
        CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,

    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    KEY idx_admin_password_history_owner (
        administrator_id,
        created_at
    ),

    CONSTRAINT fk_admin_password_history_owner
        FOREIGN KEY (administrator_id)
        REFERENCES administrators (id)
        ON DELETE CASCADE

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
