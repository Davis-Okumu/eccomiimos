import {
    QueryClientProvider,
} from '@tanstack/react-query';

import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';

import { queryClient } from '../api/query.client.js';
import CustomerAuthProvider from './CustomerAuthProvider.jsx';

export default function AppProviders({
    children,
}) {
    return (
        <QueryClientProvider client={queryClient}>
            <BrowserRouter>
                <CustomerAuthProvider>
                {children}

                <Toaster
                    position="top-right"
                    toastOptions={{
                        duration: 4000,
                        style: {
                            fontFamily: 'var(--font-body)',
                            fontSize: '0.875rem',
                            color: 'var(--color-text)',
                            background: 'var(--color-surface)',
                            border: '1px solid var(--color-border)',
                            borderRadius: 'var(--radius-md)',
                            boxShadow: 'var(--shadow-md)',
                        },
                    }}
                />
            </CustomerAuthProvider>
            </BrowserRouter>
        </QueryClientProvider>
    );
}
