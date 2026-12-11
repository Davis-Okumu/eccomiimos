export function getOnlinePaymentReadiness(registry) {
    const methods = registry.listMethods();

    return Object.freeze({
        enabled: registry.enabled,
        mode: registry.mode,
        persistenceConnected: false,
        settlementConnected: false,
        webhookRoutesConnected: false,
        reconciliationConnected: false,
        refundsConnected: false,
        available: false,
        methods: methods.map(method => Object.freeze({
            code: method.code,
            name: method.name,
            configured: method.configured,
            available: false,
            reason: 'FINANCIAL_INTEGRATION_PENDING',
        })),
    });
}
