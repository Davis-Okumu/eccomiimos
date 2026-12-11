-- Extend the existing commercial proof operation allowlist.
-- Preserve all historical operation values and proof records.

ALTER TABLE commercial_authorization_proofs
    DROP CHECK chk_commercial_proof_operation,
    ADD CONSTRAINT chk_commercial_proof_operation
        CHECK (
            operation IN (
                'reservation.confirm',
                'reservation.release',
                'sale.create',
                'sale.complete',
                'sale.cancel',
                'deposit.allocate',
                'deposit.transfer',
                'installment.allocate',
                'allocation.reverse',
                'clearance.approve',
                'clearance.revoke',
                'evidence_source.register',
                'evidence_source.verify',
                'evidence_source.revoke'
            )
        );
