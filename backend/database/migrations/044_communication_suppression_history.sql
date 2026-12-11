-- ECCOMIIMOS
-- Communication suppression provenance and history.
-- Execution remains deferred.

CREATE TABLE IF NOT EXISTS communication_suppression_events (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36)
        CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,

    suppression_id BIGINT UNSIGNED NOT NULL,

    event_type VARCHAR(30)
        CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,

    event_source VARCHAR(50)
        CHARACTER SET ascii
        COLLATE ascii_bin NOT NULL,

    occurred_at DATETIME(6) NOT NULL,

    created_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_comm_suppression_event_public_id (
        public_id
    ),

    KEY idx_comm_suppression_event_history (
        suppression_id,
        id
    ),

    CONSTRAINT fk_comm_suppression_event_parent
        FOREIGN KEY (suppression_id)
        REFERENCES communication_suppressions (id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_comm_suppression_event_type
        CHECK (
            event_type IN (
                'asserted',
                'released'
            )
        ),

    CONSTRAINT chk_comm_suppression_event_source
        CHECK (
            event_source IN (
                'recipient_request',
                'provider_event',
                'administrator',
                'system'
            )
        )
) ENGINE=InnoDB;
