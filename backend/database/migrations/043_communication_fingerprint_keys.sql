CREATE TABLE IF NOT EXISTS communication_fingerprint_keys (
    fingerprint_version SMALLINT UNSIGNED NOT NULL,

    key_verifier CHAR(64)
        CHARACTER SET ascii
        COLLATE ascii_bin
        NOT NULL,

    registered_at DATETIME(6)
        NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (fingerprint_version),

    CONSTRAINT chk_communication_fingerprint_version
        CHECK (fingerprint_version > 0)

) ENGINE = InnoDB
  DEFAULT CHARACTER SET = utf8mb4
  COLLATE = utf8mb4_0900_ai_ci;
