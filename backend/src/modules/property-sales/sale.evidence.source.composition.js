import {
    createPrivateEvidenceStorageReader,
} from './sale.evidence.storage.js';

import {
    createEvidenceSourceResolver,
} from './sale.evidence.source.service.js';

export function createConfiguredEvidenceSourceResolver({
    storage,
    assertRegisteredAuthority,
    assertDocumentApproval,
} = {}) {
    if (
        typeof assertRegisteredAuthority !== 'function' ||
        typeof assertDocumentApproval !== 'function'
    ) {
        throw new TypeError(
            'Independent evidence verification required.',
        );
    }

    const readPrivateMedia =
        createPrivateEvidenceStorageReader(
            storage,
        );

    return createEvidenceSourceResolver({
        readPrivateMedia,
        assertRegisteredAuthority,
        assertDocumentApproval,
    });
}

export const EVIDENCE_SOURCE_COMPOSITION_CAPABILITIES =
    Object.freeze({
        concreteLocalStorageReader: true,
        existingSourceResolverIntegration: true,
        explicitStorageConfiguration: true,
        authorityVerificationRequired: true,
        documentApprovalRequired: true,
        permissiveDefaultVerifier: false,
        centralApplicationRegistration: false,
        activationReady: false,
    });
