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

                    {Object.keys(accountResources).map(resource => (
                        <Route
                            key={resource}
                            path={resource}
                            element={
                                <AccountResourcePage
                                    resource={resource}
                                />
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
