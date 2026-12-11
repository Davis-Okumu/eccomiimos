CREATE TABLE commercial_clearance_evidence (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36) NOT NULL,

    property_id BIGINT UNSIGNED NOT NULL,

    reservation_id BIGINT UNSIGNED NULL,

    sale_id BIGINT UNSIGNED NULL,

    clearance_type ENUM(
        'reservation_conversion',
        'legal_completion',
        'financial_cancellation',
        'ownership_transfer'
    ) NOT NULL,

    resource_row_version BIGINT UNSIGNED NOT NULL,

    evidence_reference VARCHAR(190) NOT NULL,

    evidence_digest CHAR(64)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,

    approved_by_admin_id BIGINT UNSIGNED NOT NULL,

    approved_at DATETIME(6) NOT NULL,

    expires_at DATETIME(6) NOT NULL,

    created_at DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_commercial_clearance_public_id (
        public_id
    ),

    KEY idx_clearance_reservation (
        reservation_id,
        clearance_type,
        resource_row_version,
        expires_at
    ),

    KEY idx_clearance_sale (
        sale_id,
        clearance_type,
        resource_row_version,
        expires_at
    ),

    KEY idx_clearance_property (
        property_id,
        clearance_type
    ),

    KEY idx_clearance_approver (
        approved_by_admin_id,
        approved_at
    ),

    CONSTRAINT fk_clearance_property
        FOREIGN KEY (property_id)
        REFERENCES properties (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_clearance_reservation
        FOREIGN KEY (reservation_id)
        REFERENCES property_reservations (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_clearance_sale
        FOREIGN KEY (sale_id)
        REFERENCES property_sales (id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_clearance_resource
        CHECK (
            (
                clearance_type = 'reservation_conversion'
                AND reservation_id IS NOT NULL
                AND sale_id IS NULL
            )
            OR
            (
                clearance_type <> 'reservation_conversion'
                AND reservation_id IS NULL
                AND sale_id IS NOT NULL
            )
        ),

    CONSTRAINT chk_clearance_version
        CHECK (resource_row_version > 0),

    CONSTRAINT chk_clearance_expiry
        CHECK (expires_at > approved_at)

) ENGINE=InnoDB;


CREATE TABLE commercial_clearance_revocations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36) NOT NULL,

    evidence_id BIGINT UNSIGNED NOT NULL,

    revoked_by_admin_id BIGINT UNSIGNED NOT NULL,

    reason_code VARCHAR(64) NOT NULL,

    revoked_at DATETIME(6) NOT NULL,

    created_at DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_clearance_revocation_public_id (
        public_id
    ),

    UNIQUE KEY uq_clearance_revocation_evidence (
        evidence_id
    ),

    KEY idx_clearance_revocation_actor (
        revoked_by_admin_id,
        revoked_at
    ),

    CONSTRAINT fk_clearance_revocation_evidence
        FOREIGN KEY (evidence_id)
        REFERENCES commercial_clearance_evidence (id)
        ON DELETE RESTRICT

) ENGINE=InnoDB;
