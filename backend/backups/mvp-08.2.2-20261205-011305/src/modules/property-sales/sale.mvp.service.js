import {
    NotFoundError,
} from '../../errors/index.js';

import {
    assertAdmin,
    clientScope,
} from '../invoices/finance.shared.js';

import {
    listSales,
    findSale,
    listReservations,
} from './sale.mvp.repository.js';

function scope(auth) {
    if (auth?.actorType === 'admin') {
        assertAdmin(auth, 'property_sales', 'read');
        return null;
    }

    return clientScope(auth);
}

export async function getSales(input, auth) {
    return listSales({
        ...input,
        clientId: scope(auth),
    });
}

export async function getSale(publicId, auth) {
    const sale = await findSale(
        publicId,
        scope(auth),
    );

    if (!sale) {
        throw new NotFoundError(
            'Property sale not found.',
        );
    }

    return sale;
}

export async function getReservations(input, auth) {
    return listReservations({
        ...input,
        clientId: scope(auth),
    });
}