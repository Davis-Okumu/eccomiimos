import { useState } from 'react';

import { appConfig } from '../../config/app.config.js';
import { createPreviewId } from '../../utils/management.utils.js';
import { CrmPreviewContext } from './CrmPreviewContext.js';
import { initialCrmRecords } from './crm-preview.data.js';
import { validateCrmRecord } from './crm.utils.js';

export default function CrmPreviewProvider({ children }) {
    const enabled =
        appConfig.isDevelopment && appConfig.previewEnabled;

    const [records, setRecords] = useState(() =>
        enabled
            ? structuredClone(initialCrmRecords)
            : {
                customers: [],
                leads: [],
                enquiries: [],
                appointments: [],
                quotations: [],
            },
    );

    function save(type, record) {
        if (!enabled || !Object.hasOwn(records, type)) {
            return 'Preview operations are unavailable.';
        }

        const error = validateCrmRecord(type, record, records);

        if (error) return error;

        const existing = records[type].find(
            item => item.id === record.id,
        );

        if (
            type === 'leads' &&
            existing?.customerId &&
            record.status !== 'converted'
        ) {
            return 'A converted lead cannot be reopened in this preview.';
        }

        if (
            type === 'quotations' &&
            existing &&
            ['accepted', 'declined', 'cancelled'].includes(existing.status)
        ) {
            return 'This quotation is closed and cannot be edited.';
        }

        const next = {
            ...record,
            updatedAt: new Date().toISOString(),
        };

        setRecords(current => ({
            ...current,
            [type]: current[type].some(item => item.id === next.id)
                ? current[type].map(item =>
                    item.id === next.id ? next : item,
                )
                : [...current[type], next],
        }));

        return '';
    }

    function convertLead(id) {
        if (!enabled) return 'Preview operations are unavailable.';

        const lead = records.leads.find(item => item.id === id);

        if (!lead || lead.customerId || lead.status === 'converted') {
            return 'This lead is unavailable or already converted.';
        }

        if (lead.status !== 'qualified') {
            return 'Qualify the lead before conversion.';
        }

        const email = lead.email?.trim().toLowerCase();
        const phone = lead.phone?.replace(/\D/g, '');

        const existing = records.customers.find(item =>
            (email && item.email?.trim().toLowerCase() === email) ||
            (phone && item.phone?.replace(/\D/g, '') === phone),
        );

        const customer = existing || {
            id: createPreviewId('customer'),
            title: lead.title,
            email: lead.email || '',
            phone: lead.phone || '',
            status: 'active',
            notes: 'Created from an illustrative lead.',
        };

        setRecords(current => ({
            ...current,
            customers: existing
                ? current.customers
                : [...current.customers, customer],
            leads: current.leads.map(item =>
                item.id === id
                    ? {
                        ...item,
                        status: 'converted',
                        customerId: customer.id,
                    }
                    : item,
            ),
        }));

        return '';
    }

    function remove(type, id) {
        if (!enabled || !Object.hasOwn(records, type)) {
            return 'Preview operations are unavailable.';
        }

        if (type === 'customers') {
            const linked = [
                ...records.leads,
                ...records.enquiries,
                ...records.appointments,
                ...records.quotations,
            ].some(item => item.customerId === id);

            if (linked) {
                return 'This customer has related records. Archive the profile instead.';
            }
        }

        if (type === 'quotations') {
            const item = records.quotations.find(
                entry => entry.id === id,
            );

            if (item?.status !== 'draft') {
                return 'Only draft quotations can be removed.';
            }
        }

        setRecords(current => ({
            ...current,
            [type]: current[type].filter(item => item.id !== id),
        }));

        return '';
    }

    return (
        <CrmPreviewContext.Provider
            value={{ enabled, records, save, remove, convertLead }}
        >
            {children}
        </CrmPreviewContext.Provider>
    );
}