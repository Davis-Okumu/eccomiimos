import {
    Routes,
    Route,
} from 'react-router-dom';

import FoundationPage
    from '../pages/home/FoundationPage.jsx';

import PreviewPage
    from '../pages/errors/PreviewPage.jsx';

import ScrollToTop from './ScrollToTop.jsx';

export default function AppRoutes() {
    return (
        <>
            <ScrollToTop />

            <Routes>
                <Route
                    path="/"
                    element={<FoundationPage />}
                />

                <Route
                    path="*"
                    element={<PreviewPage />}
                />
            </Routes>
        </>
    );
}
