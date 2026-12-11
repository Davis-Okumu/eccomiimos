CREATE TABLE reservation_deposit_transfers (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    public_id CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    reservation_id BIGINT UNSIGNED NOT NULL,
    sale_id BIGINT UNSIGNED NOT NULL,

    transferred_by_admin_id BIGINT UNSIGNED NOT NULL,

    transferred_amount DECIMAL(19,4) NOT NULL,
    currency CHAR(3) NOT NULL,

    created_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_deposit_transfer_public_id (public_id),
    UNIQUE KEY uq_deposit_transfer_reservation (reservation_id),
    UNIQUE KEY uq_deposit_transfer_sale (sale_id),

    FOREIGN KEY (reservation_id)
        REFERENCES property_reservations (id)
        ON DELETE RESTRICT,

    FOREIGN KEY (sale_id)
        REFERENCES property_sales (id)
        ON DELETE RESTRICT,

    FOREIGN KEY (transferred_by_admin_id)
        REFERENCES administrators (id)
        ON DELETE RESTRICT,

    CHECK (transferred_amount >= 0)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE reservation_deposit_transfer_items (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

    transfer_id BIGINT UNSIGNED NOT NULL,

    source_allocation_id BIGINT UNSIGNED NOT NULL,
    replacement_allocation_id BIGINT UNSIGNED NOT NULL,

    sale_installment_id BIGINT UNSIGNED NOT NULL,

    transferred_amount DECIMAL(19,4) NOT NULL,

    created_at DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (id),

    UNIQUE KEY uq_deposit_replacement_allocation (
        replacement_allocation_id
    ),

    UNIQUE KEY uq_deposit_source_installment (
        source_allocation_id,
        sale_installment_id
    ),

    KEY idx_deposit_transfer_items_transfer (
        transfer_id
    ),

    FOREIGN KEY (transfer_id)
        REFERENCES reservation_deposit_transfers (id)
        ON DELETE RESTRICT,

    FOREIGN KEY (source_allocation_id)
        REFERENCES payment_allocations (id)
        ON DELETE RESTRICT,

    FOREIGN KEY (replacement_allocation_id)
        REFERENCES payment_allocations (id)
        ON DELETE RESTRICT,

    FOREIGN KEY (sale_installment_id)
        REFERENCES property_sale_installments (id)
        ON DELETE RESTRICT,

    CHECK (transferred_amount > 0),

    CHECK (
        source_allocation_id <>
        replacement_allocation_id
    )
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
