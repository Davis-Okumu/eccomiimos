import {
    createCampaignRecoveryCoordinator,
} from './campaign.recovery-coordinator.service.js';

export function createCampaignRecoveryService(options = {}) {
    return createCampaignRecoveryCoordinator(options);
}

export function getCampaignRecoveryCapabilities() {
    return Object.freeze({
        boundedCampaignRecovery: true,
        persistentRecoveryCursorIntegrated: true,
        durableRecoveryCursorIntegrated: true,
        distributedRecoveryOwnershipIntegrated: true,
        transactionalRecipientCheckpointIntegrated: true,
        persistentFailureBackoffIntegrated: true,
        backgroundJobRegistryIntegrated: true,
        shutdownAwareRecovery: true,

        automaticSchedulingEnabled: false,
        automaticSuccessorEnqueue: false,
        automaticRetryAllowed: false,
        providerRequestsEnabled: false,
        runtimeVerified: false,
        activationReady: false,
    });
}
