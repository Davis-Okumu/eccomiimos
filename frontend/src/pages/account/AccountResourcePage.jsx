import { Info } from 'lucide-react';

import AccountSection from '../../components/account/AccountSection.jsx';
import AccountEmptyState from '../../components/account/AccountEmptyState.jsx';
import { accountResources } from '../../features/account/account-resources.js';
import { usePageTitle } from '../../hooks/usePageTitle.js';

import './AccountResourcePage.css';

export default function AccountResourcePage({ resource }) {
    const configuration = accountResources[resource];

    usePageTitle(configuration.title);

    return (
        <AccountSection
            title={configuration.title}
            description={configuration.description}
        >
            <div className="account-resource__notice">
                <Info size={18} />

                <span>
                    Live customer data is not connected.
                    No private records have been requested.
                </span>
            </div>

            <div className="account-resource__table">
                <table>
                    <caption className="visually-hidden">
                        {configuration.title}
                    </caption>

                    <thead>
                        <tr>
                            {configuration.columns.map(column => (
                                <th key={column} scope="col">
                                    {column}
                                </th>
                            ))}
                        </tr>
                    </thead>

                    <tbody>
                        <tr>
                            <td colSpan={configuration.columns.length}>
                                Data unavailable
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <AccountEmptyState
                icon={configuration.icon}
                title={configuration.emptyTitle}
                description={configuration.emptyDescription}
                actionLabel={configuration.actionLabel}
                actionTo={configuration.actionTo}
            />
        </AccountSection>
    );
}
