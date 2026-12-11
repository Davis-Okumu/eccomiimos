import NotificationWorkspace
    from '../../../features/notifications/NotificationWorkspace.jsx';

import {
    accountPreviewEnabled,
} from '../../../features/auth/auth-preview.js';

export default function CustomerNotificationsPage() {
    return (
        <NotificationWorkspace
            previewEnabled={accountPreviewEnabled}
        />
    );
}