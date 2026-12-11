CREATE TABLE clients (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,

    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,

    email VARCHAR(254) NOT NULL,

    password_hash VARCHAR(255)
        CHARACTER SET ascii
        COLLATE ascii_bin NULL,

    phone VARCHAR(32) NULL,

    client_type ENUM(
        'individual',
        'company'
    ) NOT NULL DEFAULT 'individual',

    company_name VARCHAR(200) NULL,

    status ENUM(
        'pending',
        'active',
        'inactive',
        'suspended',
        'archived'
    ) NOT NULL DEFAULT 'pending',

    registration_source ENUM(
        'website',
        'administrator',
        'referral',
        'import'
    ) NOT NULL DEFAULT 'website',

    email_verified_at DATETIME(6) NULL,
    phone_verified_at DATETIME(6) NULL,

    failed_login_attempts SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    locked_until DATETIME(6) NULL,

    mfa_required TINYINT UNSIGNED NOT NULL DEFAULT 0,
    must_change_password TINYINT UNSIGNED NOT NULL DEFAULT 0,

    password_changed_at DATETIME(6) NULL,
    last_login_at DATETIME(6) NULL,
    last_login_ip VARBINARY(16) NULL,

    preferred_currency CHAR(3) NOT NULL DEFAULT 'KES',
    locale VARCHAR(20) NOT NULL DEFAULT 'en-KE',
    timezone VARCHAR(64) NOT NULL DEFAULT 'Africa/Nairobi',

    terms_accepted_at DATETIME(6) NULL,
    terms_version VARCHAR(50) NULL,

    privacy_accepted_at DATETIME(6) NULL,
    privacy_version VARCHAR(50) NULL,

    created_by_admin_id BIGINT UNSIGNED NULL,
    updated_by_admin_id BIGINT UNSIGNED NULL,

    archived_at DATETIME(6) NULL,

    row_version BIGINT UNSIGNED NOT NULL DEFAULT 1,

    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    updated_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_clients_public_id (
        public_id
    ),

    UNIQUE KEY uq_clients_email (
        email
    ),

    KEY idx_clients_phone (
        phone
    ),

    KEY idx_clients_status (
        status,
        created_at
    ),

    KEY idx_clients_type (
        client_type,
        status
    ),

    KEY idx_clients_created_by (
        created_by_admin_id
    ),

    KEY idx_clients_updated_by (
        updated_by_admin_id
    ),

    CONSTRAINT fk_clients_created_by
        FOREIGN KEY (created_by_admin_id)
        REFERENCES administrators (id)
        ON DELETE SET NULL,

    CONSTRAINT fk_clients_updated_by
        FOREIGN KEY (updated_by_admin_id)
        REFERENCES administrators (id)
        ON DELETE SET NULL,

    CONSTRAINT chk_clients_mfa
        CHECK (mfa_required IN (0, 1)),

    CONSTRAINT chk_clients_password_change
        CHECK (must_change_password IN (0, 1)),

    CONSTRAINT chk_clients_version
        CHECK (row_version > 0),

    CONSTRAINT chk_clients_company
        CHECK (
            client_type <> 'company'
            OR company_name IS NOT NULL
        )

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


CREATE TABLE client_addresses (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,

    client_id BIGINT UNSIGNED NOT NULL,

    address_type ENUM(
        'residential',
        'business',
        'billing',
        'site',
        'other'
    ) NOT NULL DEFAULT 'residential',

    label VARCHAR(100) NULL,
    recipient_name VARCHAR(200) NULL,
    recipient_phone VARCHAR(32) NULL,

    address_line_1 VARCHAR(255) NOT NULL,
    address_line_2 VARCHAR(255) NULL,

    city VARCHAR(100) NULL,
    county VARCHAR(100) NULL,
    postal_code VARCHAR(20) NULL,

    country_code CHAR(2) NOT NULL DEFAULT 'KE',

    latitude DECIMAL(10,7) NULL,
    longitude DECIMAL(10,7) NULL,

    is_default TINYINT UNSIGNED NOT NULL DEFAULT 0,

    default_address_type VARCHAR(20)
        GENERATED ALWAYS AS (
            CASE
                WHEN is_default = 1
                    AND archived_at IS NULL
                THEN address_type
                ELSE NULL
            END
        ) STORED,

    archived_at DATETIME(6) NULL,

    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    updated_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_client_addresses_public_id (
        public_id
    ),

    UNIQUE KEY uq_client_addresses_default (
        client_id,
        default_address_type
    ),

    KEY idx_client_addresses_owner (
        client_id,
        archived_at
    ),

    CONSTRAINT fk_client_addresses_owner
        FOREIGN KEY (client_id)
        REFERENCES clients (id)
        ON DELETE CASCADE,

    CONSTRAINT chk_client_addresses_default
        CHECK (is_default IN (0, 1)),

    CONSTRAINT chk_client_addresses_latitude
        CHECK (
            latitude IS NULL
            OR latitude BETWEEN -90 AND 90
        ),

    CONSTRAINT chk_client_addresses_longitude
        CHECK (
            longitude IS NULL
            OR longitude BETWEEN -180 AND 180
        ),

    CONSTRAINT chk_client_addresses_coordinates
        CHECK (
            (latitude IS NULL AND longitude IS NULL)
            OR
            (latitude IS NOT NULL AND longitude IS NOT NULL)
        )

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


CREATE TABLE client_preferences (
    client_id BIGINT UNSIGNED NOT NULL,

    email_notifications TINYINT UNSIGNED NOT NULL DEFAULT 1,
    sms_notifications TINYINT UNSIGNED NOT NULL DEFAULT 0,
    marketing_email TINYINT UNSIGNED NOT NULL DEFAULT 0,
    marketing_sms TINYINT UNSIGNED NOT NULL DEFAULT 0,
    property_alerts TINYINT UNSIGNED NOT NULL DEFAULT 0,
    project_alerts TINYINT UNSIGNED NOT NULL DEFAULT 1,

    marketing_email_consent_at DATETIME(6) NULL,
    marketing_sms_consent_at DATETIME(6) NULL,

    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    updated_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (client_id),

    CONSTRAINT fk_client_preferences_owner
        FOREIGN KEY (client_id)
        REFERENCES clients (id)
        ON DELETE CASCADE,

    CONSTRAINT chk_client_preferences_flags
        CHECK (
            email_notifications IN (0, 1)
            AND sms_notifications IN (0, 1)
            AND marketing_email IN (0, 1)
            AND marketing_sms IN (0, 1)
            AND property_alerts IN (0, 1)
            AND project_alerts IN (0, 1)
        ),

    CONSTRAINT chk_client_preferences_email_consent
        CHECK (
            marketing_email = 0
            OR marketing_email_consent_at IS NOT NULL
        ),

    CONSTRAINT chk_client_preferences_sms_consent
        CHECK (
            marketing_sms = 0
            OR marketing_sms_consent_at IS NOT NULL
        )

) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
