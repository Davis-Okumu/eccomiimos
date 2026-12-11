ALTER TABLE payment_allocations
    DROP CHECK payment_allocations_chk_2,

    ADD COLUMN reservation_id BIGINT UNSIGNED NULL
        AFTER sale_installment_id,

    ADD CONSTRAINT fk_payment_allocations_reservation
        FOREIGN KEY (reservation_id)
        REFERENCES property_reservations (id)
        ON DELETE RESTRICT,

    ADD KEY idx_payment_allocations_reservation (
        reservation_id,
        reversed_at,
        payment_id
    ),

    ADD CONSTRAINT chk_payment_allocations_single_target
        CHECK (
            (invoice_id IS NOT NULL)
            + (invoice_installment_id IS NOT NULL)
            + (sale_installment_id IS NOT NULL)
            + (reservation_id IS NOT NULL)
            = 1
        );
