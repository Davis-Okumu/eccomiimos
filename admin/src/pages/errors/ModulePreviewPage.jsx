import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

import PageHeader from '../../components/common/PageHeader.jsx';
import EmptyState from '../../components/feedback/EmptyState.jsx';

import {
    findNavigationItem,
} from '../../constants/navigation.constants.js';

export default function ModulePreviewPage() {
    const { pathname } = useLocation();
    const module = findNavigationItem(pathname);

    const title = module?.label || 'Management module';

    useEffect(() => {
        document.title = `${title} | ECCOMIIMOS Admin`;
    }, [title]);

    return (
        <>
            <PageHeader
                eyebrow="Administration"
                title={title}
                description={`Manage ${title.toLowerCase()} from this workspace.`}
            />

            <section className="admin-card">
                <EmptyState
                    icon={module?.icon}
                    title="Management interface under development"
                    description="This module is registered in the administration workspace. Its complete management tools will be installed in the upcoming implementation batch."
                >
                    <Link
                        to="/"
                        className="admin-button admin-button--secondary"
                    >
                        <ArrowLeft size={16} />
                        Return to dashboard
                    </Link>
                </EmptyState>
            </section>
        </>
    );
}
