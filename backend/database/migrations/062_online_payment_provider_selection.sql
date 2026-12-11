ALTER TABLE `online_payment_intents`
    DROP CHECK `online_payment_intents_chk_4`,
    ADD CONSTRAINT `chk_online_payment_provider_method`
        CHECK (
            (
                `method_code` = 'mpesa'
                AND `provider_code` IN ('mpesa', 'paystack')
            )
            OR
            (
                `method_code` = 'card'
                AND `provider_code` = 'paystack'
            )
        );
