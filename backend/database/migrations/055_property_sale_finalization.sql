CREATE TABLE property_sale_finalizations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    public_id CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    sale_id BIGINT UNSIGNED NOT NULL,
    administrator_id BIGINT UNSIGNED NOT NULL,

    operation VARCHAR(30) NOT NULL,
    previous_status VARCHAR(50) NOT NULL,
    final_status VARCHAR(50) NOT NULL,

    reason_code VARCHAR(60) NOT NULL,

    sale_amount DECIMAL(19,4) NOT NULL,
    settled_amount DECIMAL(19,4) NOT NULL,
    currency CHAR(3) NOT NULL,

    previous_row_version BIGINT UNSIGNED NOT NULL,
    final_row_version BIGINT UNSIGNED NOT NULL,

    ownership_history_id BIGINT UNSIGNED NULL,

    created_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),
    UNIQUE KEY uq_sale_finalization_public_id (public_id),
    UNIQUE KEY uq_sale_finalization_sale (sale_id),
    UNIQUE KEY uq_sale_finalization_ownership (
        ownership_history_id
    ),

    KEY idx_sale_finalization_administrator (
        administrator_id,
        created_at
    ),

    CONSTRAINT fk_sale_finalization_sale
        FOREIGN KEY (sale_id)
        REFERENCES property_sales (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_sale_finalization_administrator
        FOREIGN KEY (administrator_id)
        REFERENCES administrators (id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_sale_finalization_ownership
        FOREIGN KEY (ownership_history_id)
        REFERENCES property_ownership_history (id)
        ON DELETE RESTRICT,

    CONSTRAINT chk_sale_finalization_amounts
        CHECK (
            sale_amount > 0
            AND settled_amount >= 0
            AND settled_amount <= sale_amount
        ),

    CONSTRAINT chk_sale_finalization_version
        CHECK (
            final_row_version = previous_row_version + 1
        ),

    CONSTRAINT chk_sale_finalization_operation
        CHECK (
            previous_status = 'pending'
            AND (
                (
                    operation = 'complete'
                    AND final_status = 'completed'
                    AND settled_amount = sale_amount
                    AND ownership_history_id IS NOT NULL
                )
                OR
                (
                    operation = 'cancel'
                    AND final_status = 'cancelled'
                    AND settled_amount = 0
                    AND ownership_history_id IS NULL
                )
            )
        )
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
