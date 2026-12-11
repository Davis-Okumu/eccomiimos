import CustomerNotificationsPage from '../pages/account/notifications/CustomerNotificationsPage.jsx';
import DocumentWorkspacePage from '../pages/account/documents/DocumentWorkspacePage.jsx';
import PaymentWorkspacePage from '../pages/account/payments/PaymentWorkspacePage.jsx';
import { Link } from 'react-router-dom';
import { Routes, Route } from 'react-router-dom';
import { FolderOpen } from 'lucide-react';

import AccountLayout from '../layouts/AccountLayout.jsx';
import AccountAccessGate from '../components/account/AccountAccessGate.jsx';
import AccountSection from '../components/account/AccountSection.jsx';
import AccountEmptyState from '../components/account/AccountEmptyState.jsx';

import AccountDashboardPage from '../pages/account/AccountDashboardPage.jsx';
import AccountProfilePage from '../pages/account/AccountProfilePage.jsx';
import AccountFavouritesPage from '../pages/account/AccountFavouritesPage.jsx';
import AccountResourcePage from '../pages/account/AccountResourcePage.jsx';

import { accountResources } from '../features/account/account-resources.js';

function AccountNotFound() {
    return (
        <AccountSection title="Account page not found">
            <AccountEmptyState
                icon={FolderOpen}
                title="This page is unavailable."
                description="Choose another section from your customer account navigation."
                actionLabel="Return to account"
                actionTo="/account"
            />
        </AccountSection>
    );
}

export default function AccountRoutes() {
    return (
        <AccountAccessGate>
            <Routes>
                <Route element={<AccountLayout />}>
                    <Route index element={<AccountDashboardPage />} />

                    <Route
                        path="profile"
                        element={<AccountProfilePage />}
                    />

                    <Route
                        path="favourites"
                        element={<AccountFavouritesPage />}
                    />

                    <Route
                        path="payments/checkout"
                        element={<PaymentWorkspacePage />}
                    />
                    <Route
                        path="notifications"
                        element={<CustomerNotificationsPage />}
                    />

                    {Object.keys(accountResources).map(resource => (
                        <Route
                            key={resource}
                            path={resource}
                            element={
                                resource === 'documents' ? (
                                    <DocumentWorkspacePage />
                                ) : resource === 'payments' ? (
                                    <>
                                        <div style={{ marginBottom: '20px' }}>
                                            <Link
                                                to="/account/payments/checkout"
                                                className="epw-account-checkout-link"
                                            >
                                                Make a payment
                                            </Link>
                                        </div>

                                        <AccountResourcePage
                                            resource={resource}
                                        />
                                    </>
                                ) : (
                                    <AccountResourcePage
                                        resource={resource}
                                    />
                                )
                            }
                        />
                    ))}

                    <Route
                        path="*"
                        element={<AccountNotFound />}
                    />
                </Route>
            </Routes>
        </AccountAccessGate>
    );
}
