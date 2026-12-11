import RegistrationForm from '../../features/auth/RegistrationForm.jsx';
import { isAuthenticationEnabled } from '../../features/auth/auth.runtime.js';
import { Link } from 'react-router-dom';

import AuthLayout from '../../layouts/AuthLayout.jsx';
import AuthForm from '../../components/forms/AuthForm.jsx';
import { usePageTitle } from '../../hooks/usePageTitle.js';

export default function RegisterPage() {
    usePageTitle('Create account');

    return (
        <AuthLayout
            eyebrow="Begin your journey"
            title="A place for your plans."
            description="Create your personal space for discovering properties and managing your projects."
            footer={
                <>
                    Already registered?{' '}
                    <Link to="/login">Sign in</Link>
                    {' | '}
                    <Link to="/privacy-policy">Privacy</Link>
                    {' | '}
                    <Link to="/terms-and-conditions">Terms</Link>
                </>
            }
        >
            {isAuthenticationEnabled() ? (
                <RegistrationForm />
            ) : (
                <AuthForm mode="register" />
            )}
        </AuthLayout>
    );
}
