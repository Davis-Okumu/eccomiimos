import { Navigate, Outlet } from 'react-router-dom';

import { appConfig } from '../../config/app.config.js';
import { useAuth } from '../../hooks/useAuth.js';

export default function AdminAccessGate() {
    const { previewActive } = useAuth();

    if (
        appConfig.isDevelopment &&
        appConfig.previewEnabled &&
        previewActive
    ) {
        return <Outlet />;
    }

    return <Navigate to="/login" replace />;
}
