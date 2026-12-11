import AppProviders from './context/AppProviders.jsx';
import AppRoutes from './routes/AppRoutes.jsx';

import AppErrorBoundary from './components/feedback/AppErrorBoundary.jsx';

export default function App() {
    return (
        <AppErrorBoundary>
            <AppProviders>
                <AppRoutes />
            </AppProviders>
        </AppErrorBoundary>
    );
}
