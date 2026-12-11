ALTER TABLE commercial_clearance_evidence
    ADD CONSTRAINT fk_clearance_approved_by_admin
        FOREIGN KEY (approved_by_admin_id)
        REFERENCES administrators (id)
        ON DELETE RESTRICT;

ALTER TABLE commercial_clearance_revocations
    ADD CONSTRAINT fk_clearance_revoked_by_admin
        FOREIGN KEY (revoked_by_admin_id)
        REFERENCES administrators (id)
        ON DELETE RESTRICT;
