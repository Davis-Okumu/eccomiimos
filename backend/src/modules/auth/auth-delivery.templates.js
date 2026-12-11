import {
    AUTH_DELIVERY_TYPES,
} from './auth-delivery.constants.js';

const BRAND = 'ECCOMIIMOS';

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function normalizeName(value) {
    if (typeof value !== 'string') {
        return 'there';
    }

    const name = value
        .replace(/[\r\n\t]+/g, ' ')
        .trim()
        .slice(0, 100);

    return name || 'there';
}

function accountLabel(actorType) {
    if (actorType === 'admin') {
        return 'administrator';
    }

    if (actorType === 'client') {
        return 'customer';
    }

    throw new TypeError(
        'Invalid authentication account type.',
    );
}

function renderLayout({
    heading,
    content,
}) {
    return `
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta
        name="viewport"
        content="width=device-width, initial-scale=1"
    >
    <title>${escapeHtml(heading)}</title>
</head>
<body style="
    margin:0;
    padding:24px;
    background:#f5f2ec;
    color:#252525;
    font-family:Arial,sans-serif;
">
    <div style="
        max-width:560px;
        margin:0 auto;
        background:#ffffff;
        border:1px solid #e5e1d9;
    ">
        <div style="
            background:#172c26;
            padding:28px;
            color:#ffffff;
        ">
            <div style="
                font-size:22px;
                font-weight:bold;
                letter-spacing:2px;
            ">
                ${BRAND}
            </div>
            <div style="
                margin-top:8px;
                color:#d5c3a7;
                font-size:13px;
            ">
                ACCOUNT SECURITY
            </div>
        </div>

        <div style="padding:28px;">
            <h1 style="
                font-size:24px;
                line-height:1.4;
                color:#172c26;
                margin-top:0;
            ">
                ${escapeHtml(heading)}
            </h1>

            ${content}
        </div>

        <div style="
            border-top:1px solid #e5e1d9;
            padding:20px 28px;
            color:#666666;
            font-size:12px;
            line-height:1.7;
        ">
            This is an automated account security email.
            Never share authentication codes or passwords.
            <br>
            ${BRAND}
        </div>
    </div>
</body>
</html>
    `.trim();
}

export function renderEmailVerificationMessage({
    actorType,
    firstName,
    code,
    ttlSeconds,
}) {
    if (
        typeof code !== 'string' ||
        !/^\d{6}$/.test(code)
    ) {
        throw new TypeError(
            'Invalid email verification code.',
        );
    }

    if (
        !Number.isSafeInteger(ttlSeconds) ||
        ttlSeconds < 1
    ) {
        throw new TypeError(
            'Invalid verification lifetime.',
        );
    }

    const name = normalizeName(firstName);
    const label = accountLabel(actorType);

    const subject =
        'Verify your ECCOMIIMOS email address';

    const lifetimeMinutes =
        Math.ceil(ttlSeconds / 60);

    const text = [
        `Hello ${name},`,
        '',
        `Verify your ECCOMIIMOS ${label} account.`,
        '',
        `Your verification code is: ${code}`,
        '',
        `The code expires in approximately ${lifetimeMinutes} minute(s).`,
        'Do not share this code with anyone.',
        '',
        'If you did not request this code, ignore this email.',
        '',
        BRAND,
    ].join('\n');

    const html = renderLayout({
        heading: 'Verify your email address',

        content: `
            <p>Hello ${escapeHtml(name)},</p>

            <p style="line-height:1.7;">
                Use the verification code below to
                verify your ECCOMIIMOS
                ${escapeHtml(label)} account.
            </p>

            <div style="
                margin:28px 0;
                padding:22px;
                background:#f5f2ec;
                border:1px solid #e5e1d9;
                text-align:center;
                font-size:34px;
                font-weight:bold;
                letter-spacing:8px;
                color:#172c26;
            ">
                ${escapeHtml(code)}
            </div>

            <p style="line-height:1.7;">
                This code expires in approximately
                ${lifetimeMinutes} minute(s).
            </p>

            <p style="line-height:1.7;">
                Do not share this code with anyone.
                If you did not request it, ignore
                this email.
            </p>
        `,
    });

    return Object.freeze({
        messageType:
            AUTH_DELIVERY_TYPES.EMAIL_VERIFICATION,
        subject,
        text,
        html,
    });
}

export function renderPasswordChangedMessage({
    actorType,
    firstName,
}) {
    const name = normalizeName(firstName);
    const label = accountLabel(actorType);

    const subject =
        'Your ECCOMIIMOS password was changed';

    const text = [
        `Hello ${name},`,
        '',
        `The password for your ECCOMIIMOS ${label} account was changed.`,
        '',
        'If you did not make this change, contact ECCOMIIMOS support immediately.',
        '',
        BRAND,
    ].join('\n');

    const html = renderLayout({
        heading: 'Password changed',

        content: `
            <p>Hello ${escapeHtml(name)},</p>

            <p style="line-height:1.7;">
                The password for your ECCOMIIMOS
                ${escapeHtml(label)} account
                was changed.
            </p>

            <p style="line-height:1.7;">
                If you did not make this change,
                contact ECCOMIIMOS support immediately.
            </p>
        `,
    });

    return Object.freeze({
        messageType:
            AUTH_DELIVERY_TYPES.PASSWORD_CHANGED,
        subject,
        text,
        html,
    });
}


/**
 * Render an authentication password recovery email.
 *
 * The URL is generated internally by the delivery
 * service using trusted frontend configuration.
 *
 * Never expose the rendered message through an API.
 */
export function renderPasswordResetMessage({
    actorType,
    firstName,
    resetUrl,
    ttlSeconds,
}) {
    const name = normalizeName(firstName);
    const label = accountLabel(actorType);

    if (
        typeof resetUrl !== 'string' ||
        resetUrl.length > 2048
    ) {
        throw new TypeError(
            'Invalid password recovery URL.',
        );
    }

    let parsedUrl;

    try {
        parsedUrl = new URL(resetUrl);
    } catch {
        throw new TypeError(
            'Invalid password recovery URL.',
        );
    }

    if (
        !['https:', 'http:'].includes(
            parsedUrl.protocol,
        ) ||
        parsedUrl.username ||
        parsedUrl.password ||
        parsedUrl.search ||
        !parsedUrl.pathname.endsWith(
            '/reset-password',
        ) ||
        !/^#token=[A-Za-z0-9_-]{43}$/.test(
            parsedUrl.hash,
        )
    ) {
        throw new TypeError(
            'Invalid password recovery URL structure.',
        );
    }

    if (
        !Number.isSafeInteger(ttlSeconds) ||
        ttlSeconds < 60 ||
        ttlSeconds > 3600
    ) {
        throw new TypeError(
            'Invalid password recovery lifetime.',
        );
    }

    const subject =
        'Reset your ECCOMIIMOS password';

    const lifetimeMinutes =
        Math.ceil(ttlSeconds / 60);

    const safeUrl = escapeHtml(
        parsedUrl.toString(),
    );

    const text = [
        `Hello ${name},`,
        '',
        `A password reset was requested for your ECCOMIIMOS ${label} account.`,
        '',
        'Use the following link to choose a new password:',
        '',
        parsedUrl.toString(),
        '',
        `This link expires in approximately ${lifetimeMinutes} minute(s).`,
        'The link can only be used once.',
        '',
        'If you did not request a password reset, ignore this email.',
        'Your existing password will remain unchanged.',
        '',
        'Never share this recovery link with anyone.',
        '',
        BRAND,
    ].join('\n');

    const html = renderLayout({
        heading: 'Reset your password',

        content: `
            <p>Hello ${escapeHtml(name)},</p>

            <p style="line-height:1.7;">
                A password reset was requested for
                your ECCOMIIMOS
                ${escapeHtml(label)} account.
            </p>

            <p style="line-height:1.7;">
                Select the button below to choose
                a new password.
            </p>

            <div style="
                margin:32px 0;
                text-align:center;
            ">
                <a
                    href="${safeUrl}"
                    rel="noopener noreferrer"
                    style="
                        display:inline-block;
                        padding:15px 28px;
                        background:#172c26;
                        color:#ffffff;
                        text-decoration:none;
                        font-weight:bold;
                        border-radius:5px;
                    "
                >
                    Reset password
                </a>
            </div>

            <p style="line-height:1.7;">
                This link expires in approximately
                ${lifetimeMinutes} minute(s)
                and can only be used once.
            </p>

            <p style="line-height:1.7;">
                If the button does not work,
                copy the following address into
                your browser:
            </p>

            <p style="
                background:#f5f2ec;
                padding:14px;
                font-size:12px;
                overflow-wrap:anywhere;
                word-break:break-all;
            ">
                ${safeUrl}
            </p>

            <p style="line-height:1.7;">
                If you did not request this reset,
                ignore this email. Your existing
                password will remain unchanged.
            </p>

            <p style="line-height:1.7;">
                Never share this recovery link
                with anyone.
            </p>
        `,
    });

    return Object.freeze({
        messageType:
            AUTH_DELIVERY_TYPES.PASSWORD_RESET,
        subject,
        text,
        html,
    });
}
