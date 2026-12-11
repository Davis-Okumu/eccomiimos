import { useContext } from 'react';

import {
    CustomerAuthContext,
} from '../context/CustomerAuthContext.js';

export function useCustomerAuth() {
    const context = useContext(
        CustomerAuthContext,
    );

    if (!context) {
        throw new Error(
            'useCustomerAuth requires CustomerAuthProvider.',
        );
    }

    return context;
}