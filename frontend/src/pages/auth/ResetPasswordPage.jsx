import { Link } from 'react-router-dom';

import AuthLayout from '../../layouts/AuthLayout.jsx';
import AuthForm from '../../components/forms/AuthForm.jsx';
import { usePageTitle } from '../../hooks/usePageTitle.js';

export default function ResetPasswordPage() {
    usePageTitle('Reset password');

    return (
        <AuthLayout
            eyebrow="Account recovery"
            title="Create a new password."
            description="Password recovery will require a valid recovery token when the authentication service is connected."
            footer={<Link to="/login">Return to sign in</Link>}
        >
            <AuthForm mode="reset" />
        </AuthLayout>
    );
}
