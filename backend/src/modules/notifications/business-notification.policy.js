import { createHash } from 'node:crypto';

import {
    normalizeNotificationOwner,
    assertNotificationPublicId,
    assertNotificationType,
    normalizeNotificationTargetPath,
    normalizeNotificationText,
    NOTIFICATION_LIMITS,
} from './notification.policy.js';

const event = (
    notificationType,
    title,
    body,
    targetPath,
) => Object.freeze({
    notificationType,
    title,
    body,
    targetPath,
});

export const BUSINESS_NOTIFICATION_EVENTS = Object.freeze({
    INVOICE_ISSUED: 'invoice.issued',
    PAYMENT_RECORDED: 'payment.recorded',
    ONLINE_PAYMENT_VERIFIED: 'payment.online_verified',
    SANDBOX_PAYMENT_VERIFIED: 'payment.sandbox_verified',

    APPOINTMENT_CONFIRMED: 'appointment.confirmed',
    APPOINTMENT_CANCELLED: 'appointment.cancelled',
    APPOINTMENT_COMPLETED: 'appointment.completed',
    APPOINTMENT_NO_SHOW: 'appointment.no_show',

    DOCUMENT_SHARED: 'document.shared',
    PROPERTY_OFFER_UPDATED: 'property.offer_updated',
    PROPERTY_RESERVATION_UPDATED: 'property.reservation_updated',
    PROPERTY_SALE_COMPLETED: 'property.sale_completed',

    PROJECT_UPDATED: 'project.updated',
    MILESTONE_UPDATED: 'project.milestone_updated',

    QUOTATION_ISSUED: 'quotation.issued',
    CONTRACT_UPDATED: 'contract.updated',
    REFUND_COMPLETED: 'payment.refund_completed',
    SANDBOX_REFUND_COMPLETED: 'payment.sandbox_refund_completed',
});

export const BUSINESS_NOTIFICATION_REGISTRY = Object.freeze({

    'invoice.issued': event(
        'invoice',
        'New invoice available',
        'An invoice has been issued to your account. Review its details in your invoice workspace.',
        '/account/invoices',
    ),

    'payment.recorded': event(
        'payment',
        'Payment recorded',
        'A payment has been recorded against your account. Review your payment history and available receipt.',
        '/account/payments',
    ),

    'payment.online_verified': event(
        'payment',
        'Online payment verified',
        'Your online payment has been verified and recorded. Review the payment details in your account.',
        '/account/payments',
    ),

    'payment.sandbox_verified': event(
        'payment',
        'Sandbox payment verified',
        'A sandbox payment was verified. This is a test-mode record, not a live payment confirmation.',
        '/account/payments',
    ),

    'appointment.confirmed': event(
        'appointment',
        'Appointment confirmed',
        'Your appointment has been confirmed. Review its current details in your account.',
        '/account/appointments',
    ),

    'appointment.cancelled': event(
        'appointment',
        'Appointment cancelled',
        'An appointment associated with your account has been cancelled.',
        '/account/appointments',
    ),

    'appointment.completed': event(
        'appointment',
        'Appointment completed',
        'Your appointment has been marked as completed.',
        '/account/appointments',
    ),

    'appointment.no_show': event(
        'appointment',
        'Appointment status updated',
        'An appointment has been marked as not attended. Contact our team if you need assistance.',
        '/account/appointments',
    ),

    'document.shared': event(
        'document',
        'Document shared with you',
        'A document has been made available to your account. Access remains subject to current permissions.',
        '/account/documents',
    ),

    'property.offer_updated': event(
        'property_sale',
        'Property offer updated',
        'There is an update to a property offer associated with your account.',
        '/account',
    ),

    'property.reservation_updated': event(
        'property_sale',
        'Property reservation updated',
        'There is an update to your property reservation. Sign in to review the current information.',
        '/account',
    ),

    'property.sale_completed': event(
        'property_sale',
        'Property sale status updated',
        'A property sale associated with your account has been marked as completed.',
        '/account',
    ),

    'project.updated': event(
        'project',
        'Construction project updated',
        'New information is available for a construction project associated with your account.',
        '/account/projects',
    ),

    'project.milestone_updated': event(
        'milestone',
        'Project milestone updated',
        'A milestone associated with your construction project has been updated.',
        '/account/projects',
    ),

    'quotation.issued': event(
        'quotation',
        'New quotation available',
        'A quotation has been issued to your account.',
        '/account/quotations',
    ),

    'contract.updated': event(
        'contract',
        'Contract status updated',
        'A contract associated with your account has been updated.',
        '/account/documents',
    ),

    'payment.refund_completed': event(
        'payment',
        'Refund completed',
        'A refund associated with your payment has been marked as completed.',
        '/account/payments',
    ),

    'payment.sandbox_refund_completed': event(
        'payment',
        'Sandbox refund completed',
        'A test-mode refund has been reconciled. This does not represent a real transfer of funds.',
        '/account/payments',
    ),
});

export const APPOINTMENT_NOTIFICATION_EVENTS = Object.freeze({
    confirmed: BUSINESS_NOTIFICATION_EVENTS.APPOINTMENT_CONFIRMED,
    cancelled: BUSINESS_NOTIFICATION_EVENTS.APPOINTMENT_CANCELLED,
    completed: BUSINESS_NOTIFICATION_EVENTS.APPOINTMENT_COMPLETED,
    no_show: BUSINESS_NOTIFICATION_EVENTS.APPOINTMENT_NO_SHOW,
});

export function getAppointmentNotificationEvent(status) {
    if (!Object.hasOwn(APPOINTMENT_NOTIFICATION_EVENTS, status)) {
        throw new TypeError('Unsupported appointment notification status.');
    }

    return APPOINTMENT_NOTIFICATION_EVENTS[status];
}

export function getOnlinePaymentNotificationEvent(mode) {
    if (mode === 'sandbox') {
        return BUSINESS_NOTIFICATION_EVENTS.SANDBOX_PAYMENT_VERIFIED;
    }

    if (mode === 'production') {
        return BUSINESS_NOTIFICATION_EVENTS.ONLINE_PAYMENT_VERIFIED;
    }

    throw new TypeError('Invalid payment notification environment.');
}

function normalizeOccurrence(value = '1') {
    if (
        typeof value !== 'string' ||
        !/^[A-Za-z0-9_-]{1,100}$/.test(value)
    ) {
        throw new TypeError('Invalid notification occurrence.');
    }

    return value;
}

export function buildBusinessNotification({
    eventName,
    clientId,
    subjectPublicId,
    occurrence = '1',
}) {
    if (
        typeof eventName !== 'string' ||
        !Object.hasOwn(BUSINESS_NOTIFICATION_REGISTRY, eventName)
    ) {
        throw new TypeError('Unsupported business notification event.');
    }

    const owner = normalizeNotificationOwner({
        actorType: 'client',
        actorId: clientId,
    });

    const subject = assertNotificationPublicId(subjectPublicId);
    const revision = normalizeOccurrence(occurrence);

    const definition = BUSINESS_NOTIFICATION_REGISTRY[eventName];

    // The identity includes the verified recipient, event,
    // business resource and individual occurrence.
    const eventKey = JSON.stringify([
        'eccomiimos-business-notification-v1',
        owner.actorType,
        owner.actorId,
        eventName,
        subject,
        revision,
    ]);

    const digest = createHash('sha256')
        .update(eventKey, 'utf8')
        .digest('hex');

    // Deterministic UUIDv8-shaped identity.
    // The full event key is separately persisted and checked.
    const publicId = [
        digest.slice(0, 8),
        digest.slice(8, 12),
        `8${digest.slice(13, 16)}`,
        `8${digest.slice(17, 20)}`,
        digest.slice(20, 32),
    ].join('-');

    return Object.freeze({
        publicId: assertNotificationPublicId(publicId),
        owner,
        eventName,
        eventKey,
        subjectPublicId: subject,
        occurrence: revision,

        notificationType: assertNotificationType(
            definition.notificationType,
        ),

        title: normalizeNotificationText(
            definition.title,
            NOTIFICATION_LIMITS.titleLength,
        ),

        body: normalizeNotificationText(
            definition.body,
            NOTIFICATION_LIMITS.bodyLength,
        ),

        targetPath: normalizeNotificationTargetPath(
            definition.targetPath,
        ),
    });
}

export function requireNotificationTransaction(executor) {
    if (
        !executor ||
        typeof executor.execute !== 'function' ||
        typeof executor.commit !== 'function' ||
        typeof executor.rollback !== 'function'
    ) {
        throw new TypeError(
            'A transactional notification executor is required.',
        );
    }

    return executor;
}