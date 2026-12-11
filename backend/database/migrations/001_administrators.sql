CREATE TABLE administrators (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,

    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,

    email VARCHAR(254) NOT NULL,

    password_hash VARCHAR(255)
        CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,

    phone VARCHAR(32) NULL,
    job_title VARCHAR(150) NULL,
    department VARCHAR(100) NULL,

    status ENUM(
        'pending',
        'active',
        'inactive',
        'suspended',
        'archived'
    ) NOT NULL DEFAULT 'pending',

    email_verified_at DATETIME(6) NULL,
    phone_verified_at DATETIME(6) NULL,

    failed_login_attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    locked_until DATETIME(6) NULL,

    mfa_required TINYINT UNSIGNED NOT NULL DEFAULT 1,
    must_change_password TINYINT UNSIGNED NOT NULL DEFAULT 0,

    password_changed_at DATETIME(6) NULL,
    last_login_at DATETIME(6) NULL,
    last_login_ip VARBINARY(16) NULL,

    locale VARCHAR(20) NOT NULL DEFAULT 'en-KE',
    timezone VARCHAR(64) NOT NULL DEFAULT 'Africa/Nairobi',

    created_by BIGINT UNSIGNED NULL,
    updated_by BIGINT UNSIGNED NULL,

    archived_at DATETIME(6) NULL,

    row_version BIGINT UNSIGNED NOT NULL DEFAULT 1,

    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    updated_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_administrators_public_id (
        public_id
    ),

    UNIQUE KEY uq_administrators_email (
        email
    ),

    KEY idx_administrators_status (
        status,
        created_at
    ),

    KEY idx_administrators_locked_until (
        locked_until
    ),

    KEY idx_administrators_created_by (
        created_by
    ),

    KEY idx_administrators_updated_by (
        updated_by
    ),

    CONSTRAINT fk_administrators_created_by
        FOREIGN KEY (created_by)
        REFERENCES administrators (id)
        ON DELETE SET NULL,

    CONSTRAINT fk_administrators_updated_by
        FOREIGN KEY (updated_by)
        REFERENCES administrators (id)
        ON DELETE SET NULL,

    CONSTRAINT chk_administrators_mfa
        CHECK (mfa_required IN (0, 1)),

    CONSTRAINT chk_administrators_password_change
        CHECK (must_change_password IN (0, 1)),

    CONSTRAINT chk_administrators_version
        CHECK (row_version > 0)

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
