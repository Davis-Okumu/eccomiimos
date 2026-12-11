import { Link } from 'react-router-dom';

import AuthLayout from '../../layouts/AuthLayout.jsx';
import AuthForm from '../../components/forms/AuthForm.jsx';
import { usePageTitle } from '../../hooks/usePageTitle.js';

export default function LoginPage() {
    usePageTitle('Sign in');

    return (
        <AuthLayout
            title="Welcome back."
            description="Access your saved properties, enquiries and construction projects."
            footer={
                <>
                    New to ECCOMIIMOS?{' '}
                    <Link to="/register">Create an account</Link>
                </>
            }
        >
            <AuthForm mode="login" />
        </AuthLayout>
    );
}
