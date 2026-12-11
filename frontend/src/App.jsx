import AppErrorBoundary from './components/feedback/AppErrorBoundary.jsx';
import './styles/final-polish.css';

import AppProviders from './context/AppProviders.jsx';
import AppRoutes from './routes/AppRoutes.jsx';

export default function App() {
    return (
        <AppErrorBoundary>
            <AppProviders>
            <AppRoutes />
        </AppProviders>
        </AppErrorBoundary>
    );
}
