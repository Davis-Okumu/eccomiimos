CREATE TABLE `property_reservation_terms` (
    `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    `public_id` CHAR(36)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,

    `reservation_id` BIGINT UNSIGNED NOT NULL,
    `offer_id` BIGINT UNSIGNED NOT NULL,
    `negotiation_id` BIGINT UNSIGNED NULL,
    `accepted_by_admin_id` BIGINT UNSIGNED NOT NULL,

    `agreed_amount` DECIMAL(19,4) NOT NULL,
    `required_deposit` DECIMAL(19,4) NOT NULL DEFAULT 0,
    `currency` CHAR(3) NOT NULL,

    `created_at` DATETIME(6) NOT NULL
        DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`id`),
    UNIQUE KEY (`public_id`),
    UNIQUE KEY (`reservation_id`),
    UNIQUE KEY (`offer_id`),
    UNIQUE KEY (`negotiation_id`),

    FOREIGN KEY (`reservation_id`)
        REFERENCES `property_reservations` (`id`)
        ON DELETE RESTRICT,

    FOREIGN KEY (`offer_id`)
        REFERENCES `property_offers` (`id`)
        ON DELETE RESTRICT,

    FOREIGN KEY (`negotiation_id`)
        REFERENCES `property_offer_negotiations` (`id`)
        ON DELETE RESTRICT,

    FOREIGN KEY (`accepted_by_admin_id`)
        REFERENCES `administrators` (`id`)
        ON DELETE RESTRICT,

    CHECK (`agreed_amount` > 0),
    CHECK (`required_deposit` >= 0),
    CHECK (`required_deposit` <= `agreed_amount`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE `property_sales`
    ADD UNIQUE KEY `uq_property_sales_reservation`
        (`reservation_id`);

ALTER TABLE `property_sale_installments`
    ADD CONSTRAINT `chk_sale_installment_paid_amount`
        CHECK (`paid_amount` <= `amount`);
