import NotificationWorkspace
    from '../../features/notifications/NotificationWorkspace.jsx';

import { appConfig } from '../../config/app.config.js';

export default function AdminNotificationInboxPage() {
    return (
        <NotificationWorkspace
            previewEnabled={appConfig.previewEnabled === true}
        />
    );
}