import assert from 'node:assert/strict';

import {
    calculateOnlineSettlement,
    storedAmountToMinor,
} from './online-payment-settlement.policy.js';

export function verifySettlementContracts() {
    const intent = {
        id: 1,
        paymentId: 2,
        invoiceId: 3,
        clientId: 4,
        method: 'card',
        provider: 'paystack',
        providerReference: 'reference-123',
        amountMinor: 250000,
        currency: 'KES',
        status: 'pending',
    };

    const invoice = {
        id: 3,
        clientId: 4,
        currency: 'KES',
        totalAmount: '10000.0000',
        paidAmount: '5000.0000',
        propertySaleId: null,
        status: 'partially_paid',
    };

    const payment = {
        id: 2,
        clientId: 4,
        reference: 'reference-123',
        currency: 'KES',
        amount: '2500.0000',
        status: 'pending',
    };

    const evidence = {
        verified: true,
        provider: 'paystack',
        providerReference: 'reference-123',
        amountMinor: 250000,
        currency: 'KES',
    };

    const input = {
        intent,
        invoice,
        payment,
        evidence,
    };

    const partial = calculateOnlineSettlement(input);

    assert.equal(partial.paidAmount, '7500.00');
    assert.equal(partial.outstandingAmount, '2500.00');
    assert.equal(partial.nextStatus, 'partially_paid');

    const full = calculateOnlineSettlement({
        ...input,
        invoice: {
            ...invoice,
            paidAmount: '7500.0000',
        },
    });

    assert.equal(full.paidAmount, '10000.00');
    assert.equal(full.outstandingAmount, '0.00');
    assert.equal(full.nextStatus, 'paid');

    assert.equal(storedAmountToMinor('0.0000'), 0);

    const invalid = [
        {
            invoice: {
                ...invoice,
                paidAmount: '9000.0000',
            },
        },
        {
            invoice: {
                ...invoice,
                clientId: 999,
            },
        },
        {
            invoice: {
                ...invoice,
                propertySaleId: 99,
            },
        },
        {
            invoice: {
                ...invoice,
                status: 'cancelled',
            },
        },
        {
            payment: {
                ...payment,
                status: 'verified',
            },
        },
        {
            payment: {
                ...payment,
                amount: '1.00',
            },
        },
        {
            evidence: {
                ...evidence,
                verified: false,
            },
        },
        {
            evidence: {
                ...evidence,
                currency: 'USD',
            },
        },
        {
            evidence: {
                ...evidence,
                amountMinor: 1,
            },
        },
        {
            evidence: {
                ...evidence,
                providerReference: 'different',
            },
        },
        {
            intent: {
                ...intent,
                method: 'mpesa',
                provider: 'mpesa',
            },
        },
    ];

    for (const changes of invalid) {
        assert.throws(() =>
            calculateOnlineSettlement({
                ...input,
                ...changes,
            }),
        );
    }

    return {
        partialSettlement: true,
        fullSettlement: true,
        zeroBalance: true,
        invalidCasesRejected: invalid.length,
    };
}
