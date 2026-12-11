import { Router } from 'express';

import {
    parse,
    publicId,
    required,
    adminGuard,
    clientGuard,
    requirePermission,
    requireJson,
    sendCreated,
    sendSuccess,
    sendList,
} from '../enquiries/crm.shared.js';

import {
    createAppointmentSchema,
    appointmentListSchema,
    appointmentStatusInputSchema,
    appointmentAssignmentSchema,
    appointmentCancellationSchema,
    appointmentTypeSchema,
} from './appointment.validation.js';

import {
    listAppointmentTypes,
    listAppointments,
    findAppointment,
} from './appointment.repository.js';

import {
    createAppointment,
    createAppointmentType,
    assignAppointment,
    updateAppointmentStatus,
} from './appointment.service.js';

export function createPublicAppointmentsRouter() {
    const router = Router();

    router.get('/types', async (req, res) =>
        sendSuccess(res, await listAppointmentTypes())
    );

    router.post('/', requireJson, async (req, res) =>
        sendCreated(
            res,
            await createAppointment(
                parse(createAppointmentSchema, req.body),
            ),
        )
    );

    return router;
}

export function createClientAppointmentsRouter() {
    const router = Router();

    clientGuard(router);

    router.get('/types', async (req, res) =>
        sendSuccess(res, await listAppointmentTypes())
    );

    router.get('/', async (req, res) =>
        sendList(
            res,
            listAppointments(
                parse(appointmentListSchema, req.query),
                req.auth.actorId,
            ),
        )
    );

    router.post('/', requireJson, async (req, res) =>
        sendCreated(
            res,
            await createAppointment(
                parse(createAppointmentSchema, req.body),
                req.auth,
            ),
        )
    );

    router.get('/:publicId', async (req, res) =>
        sendSuccess(
            res,
            required(await findAppointment(
                publicId(req),
                req.auth.actorId,
            )),
        )
    );

    router.post(
        '/:publicId/cancel',
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await updateAppointmentStatus(
                publicId(req),
                {
                    ...parse(
                        appointmentCancellationSchema,
                        req.body,
                    ),
                    status: 'cancelled',
                },
                req.auth,
            ),
        ),
    );

    return router;
}

export function createAdminAppointmentsRouter() {
    const router = Router();

    adminGuard(router);

    router.get(
        '/types',
        requirePermission('appointments', 'read'),
        async (req, res) => sendSuccess(
            res, await listAppointmentTypes(),
        ),
    );

    router.post(
        '/types',
        requirePermission('appointments', 'create'),
        requireJson,
        async (req, res) => sendCreated(
            res,
            await createAppointmentType(
                parse(appointmentTypeSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.get(
        '/',
        requirePermission('appointments', 'read'),
        async (req, res) => sendList(
            res,
            listAppointments(
                parse(appointmentListSchema, req.query),
            ),
        ),
    );

    router.post(
        '/',
        requirePermission('appointments', 'create'),
        requireJson,
        async (req, res) => sendCreated(
            res,
            await createAppointment(
                parse(createAppointmentSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.get(
        '/:publicId',
        requirePermission('appointments', 'read'),
        async (req, res) => sendSuccess(
            res,
            required(await findAppointment(publicId(req))),
        ),
    );

    router.patch(
        '/:publicId/assignment',
        requirePermission('appointments', 'assign'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await assignAppointment(
                publicId(req),
                parse(appointmentAssignmentSchema, req.body),
                req.auth,
            ),
        ),
    );

    router.patch(
        '/:publicId/status',
        requirePermission('appointments', 'update'),
        requireJson,
        async (req, res) => sendSuccess(
            res,
            await updateAppointmentStatus(
                publicId(req),
                parse(appointmentStatusInputSchema, req.body),
                req.auth,
            ),
        ),
    );

    return router;
}