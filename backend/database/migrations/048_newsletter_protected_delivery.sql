CREATE TABLE communication_campaign_snapshots (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,
    campaign_id BIGINT UNSIGNED NOT NULL,
    template_id BIGINT UNSIGNED NOT NULL,
    content_hash CHAR(64) CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,
    encrypted_content MEDIUMTEXT NOT NULL,
    created_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),
    UNIQUE KEY uq_campaign_snapshot_public_id (public_id),
    UNIQUE KEY uq_campaign_snapshot_campaign (campaign_id),

    CONSTRAINT fk_campaign_snapshot_campaign
        FOREIGN KEY (campaign_id)
        REFERENCES communication_campaigns (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_campaign_snapshot_template
        FOREIGN KEY (template_id)
        REFERENCES communication_templates (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE newsletter_delivery_outbox (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,
    subscriber_id BIGINT UNSIGNED NOT NULL,
    campaign_snapshot_id BIGINT UNSIGNED NULL,
    token_hash CHAR(64) CHARACTER SET ascii
        COLLATE ascii_bin NULL,
    recipient_fingerprint CHAR(64) CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,
    fingerprint_version SMALLINT UNSIGNED NOT NULL,
    purpose ENUM(
        'confirmation',
        'unsubscribe',
        'campaign'
    ) NOT NULL,
    encrypted_payload MEDIUMTEXT NOT NULL,
    status ENUM(
        'pending',
        'leased',
        'dispatching',
        'accepted',
        'delivered',
        'uncertain',
        'failed',
        'cancelled',
        'expired'
    ) NOT NULL DEFAULT 'pending',
    available_at DATETIME(6) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    lease_token CHAR(36) NULL,
    lease_version BIGINT UNSIGNED NOT NULL DEFAULT 0,
    lease_expires_at DATETIME(6) NULL,
    attempt_count SMALLINT UNSIGNED NOT NULL DEFAULT 0,
    completed_at DATETIME(6) NULL,
    created_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6)
        ON UPDATE CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),
    UNIQUE KEY uq_newsletter_outbox_public_id (public_id),
    UNIQUE KEY uq_newsletter_outbox_token (token_hash),
    UNIQUE KEY uq_newsletter_outbox_campaign_recipient (
        campaign_snapshot_id,
        subscriber_id
    ),

    KEY idx_newsletter_outbox_available (
        status,
        available_at
    ),

    KEY idx_newsletter_outbox_subscriber (
        subscriber_id,
        status
    ),

    CONSTRAINT fk_newsletter_outbox_subscriber
        FOREIGN KEY (subscriber_id)
        REFERENCES newsletter_subscribers (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_newsletter_outbox_snapshot
        FOREIGN KEY (campaign_snapshot_id)
        REFERENCES communication_campaign_snapshots (id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_newsletter_outbox_purpose
        CHECK (
            (
                purpose = 'campaign'
                AND campaign_snapshot_id IS NOT NULL
                AND token_hash IS NULL
            )
            OR
            (
                purpose IN ('confirmation', 'unsubscribe')
                AND campaign_snapshot_id IS NULL
                AND token_hash IS NOT NULL
            )
        ),

    CONSTRAINT chk_newsletter_outbox_expiration
        CHECK (expires_at > available_at),

    CONSTRAINT chk_newsletter_outbox_lease
        CHECK (
            (
                status IN ('leased', 'dispatching')
                AND lease_token IS NOT NULL
                AND lease_expires_at IS NOT NULL
            )
            OR
            (
                status NOT IN ('leased', 'dispatching')
                AND lease_token IS NULL
                AND lease_expires_at IS NULL
            )
        )
) ENGINE=InnoDB;

CREATE TABLE communication_campaign_enrollments (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36) NOT NULL,
    campaign_snapshot_id BIGINT UNSIGNED NOT NULL,
    subscriber_id BIGINT UNSIGNED NOT NULL,
    outbox_id BIGINT UNSIGNED NOT NULL,
    recipient_fingerprint CHAR(64) CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,
    fingerprint_version SMALLINT UNSIGNED NOT NULL,
    created_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),
    UNIQUE KEY uq_campaign_enrollment_public_id (public_id),
    UNIQUE KEY uq_campaign_enrollment_outbox (outbox_id),

    UNIQUE KEY uq_campaign_enrollment_subscriber (
        campaign_snapshot_id,
        subscriber_id
    ),

    UNIQUE KEY uq_campaign_enrollment_recipient (
        campaign_snapshot_id,
        fingerprint_version,
        recipient_fingerprint
    ),

    CONSTRAINT fk_campaign_enrollment_snapshot
        FOREIGN KEY (campaign_snapshot_id)
        REFERENCES communication_campaign_snapshots (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_campaign_enrollment_subscriber
        FOREIGN KEY (subscriber_id)
        REFERENCES newsletter_subscribers (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_campaign_enrollment_outbox
        FOREIGN KEY (outbox_id)
        REFERENCES newsletter_delivery_outbox (id)
        ON DELETE RESTRICT
) ENGINE=InnoDB;
