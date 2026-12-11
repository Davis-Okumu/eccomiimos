import { Link } from 'react-router-dom';

import AuthLayout from '../../layouts/AuthLayout.jsx';
import AuthForm from '../../components/forms/AuthForm.jsx';
import { usePageTitle } from '../../hooks/usePageTitle.js';

export default function ForgotPasswordPage() {
    usePageTitle('Forgot password');

    return (
        <AuthLayout
            eyebrow="Account recovery"
            title="Forgot your password?"
            description="Recover access to your customer account using your registered email address once authentication is available."
            footer={<Link to="/login">Return to sign in</Link>}
        >
            <AuthForm mode="forgot" />
        </AuthLayout>
    );
}
