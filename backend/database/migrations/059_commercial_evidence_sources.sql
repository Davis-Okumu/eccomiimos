CREATE TABLE commercial_evidence_sources (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,

    evidence_reference VARCHAR(190)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,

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

    document_version_id BIGINT UNSIGNED NOT NULL,

    evidence_digest CHAR(64)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,

    authority_reference VARCHAR(190) NOT NULL,

    verification_method ENUM(
        'manual_authority_review',
        'verified_external_record',
        'verified_digital_signature',
        'financial_reconciliation'
    ) NOT NULL,

    registered_by_admin_id BIGINT UNSIGNED NOT NULL,

    verified_by_admin_id BIGINT UNSIGNED NOT NULL,

    verified_at DATETIME(6) NOT NULL,

    expires_at DATETIME(6) NOT NULL,

    created_at DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_evidence_source_public_id (
        public_id
    ),

    UNIQUE KEY uq_evidence_source_reference (
        evidence_reference
    ),

    KEY idx_evidence_source_reservation (
        reservation_id,
        clearance_type,
        resource_row_version
    ),

    KEY idx_evidence_source_sale (
        sale_id,
        clearance_type,
        resource_row_version
    ),

    KEY idx_evidence_source_document (
        document_version_id
    ),

    KEY idx_evidence_source_expiry (
        expires_at
    ),

    CONSTRAINT fk_evidence_source_property
        FOREIGN KEY (property_id)
        REFERENCES properties (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_evidence_source_reservation
        FOREIGN KEY (reservation_id)
        REFERENCES property_reservations (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_evidence_source_sale
        FOREIGN KEY (sale_id)
        REFERENCES property_sales (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_evidence_source_document
        FOREIGN KEY (document_version_id)
        REFERENCES document_versions (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_evidence_source_registrar
        FOREIGN KEY (registered_by_admin_id)
        REFERENCES administrators (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_evidence_source_verifier
        FOREIGN KEY (verified_by_admin_id)
        REFERENCES administrators (id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_evidence_source_resource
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

    CONSTRAINT chk_evidence_source_version
        CHECK (resource_row_version > 0),

    CONSTRAINT chk_evidence_source_expiry
        CHECK (expires_at > verified_at),

    CONSTRAINT chk_evidence_source_independence
        CHECK (
            registered_by_admin_id <> verified_by_admin_id
        )

) ENGINE=InnoDB;


CREATE TABLE commercial_evidence_source_revocations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,

    source_id BIGINT UNSIGNED NOT NULL,

    revoked_by_admin_id BIGINT UNSIGNED NOT NULL,

    reason_code VARCHAR(64) NOT NULL,

    revoked_at DATETIME(6) NOT NULL,

    created_at DATETIME(6)
        NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_source_revocation_public_id (
        public_id
    ),

    UNIQUE KEY uq_source_revocation_source (
        source_id
    ),

    CONSTRAINT fk_source_revocation_source
        FOREIGN KEY (source_id)
        REFERENCES commercial_evidence_sources (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_source_revocation_admin
        FOREIGN KEY (revoked_by_admin_id)
        REFERENCES administrators (id)
        ON DELETE RESTRICT

) ENGINE=InnoDB;
