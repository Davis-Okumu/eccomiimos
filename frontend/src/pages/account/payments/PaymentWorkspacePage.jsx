import { useMemo, useState } from 'react';

import {
    authenticationAvailable,
} from '../../../features/auth/auth-preview.js';

import {
    isIntegrationEnabled,
} from '../../../config/integration.config.js';

import {
    createCustomerPaymentTransport,
} from '../../../features/payments/payment.transport.js';

import {
    paymentSessionScope,
    loadCustomerPaymentWorkspace,
} from '../../../features/payments/payment-workspace.read.js';

import ReadPaymentWorkspace
    from '../../../features/payments/ReadPaymentWorkspace.jsx';
import { accountPreviewEnabled } from '../../../features/auth/auth-preview.js';
import { Link } from 'react-router-dom';

import {
    ArrowLeft,
    ArrowRight,
    Building2,
    CreditCard,
    FileText,
    Info,
    LockKeyhole,
    Receipt,
    ShieldCheck,
    Smartphone,
    Wallet,
} from 'lucide-react';

import {
    formatMoney,
    amountInput,
    parseAmount,
    validateAmount,
    paymentStatusLabels,
} from '../../../features/payments/payment.utils.js';

import {
    previewInvoices,
    previewMethods,
    previewHistory,
} from '../../../features/payments/payment.preview.js';

import './PaymentWorkspacePage.css';

const methodIcons = {
    mpesa: Smartphone,
    card: CreditCard,
};

function AuthenticatedCustomerPayments({ session, scope }) {
    const api = useMemo(
        () => createCustomerPaymentTransport({
            getSession: () => session,
        }),
        [session],
    );

    return (
        <ReadPaymentWorkspace
            api={api}
            scope={scope}
            load={loadCustomerPaymentWorkspace}
            prefix="epw"
        />
    );
}

export default function PaymentWorkspacePage({
    session = null,
} = {}) {
    const scope = paymentSessionScope(session, 'customer');

    const connected =
        authenticationAvailable === true &&
        isIntegrationEnabled('liveAuthentication') &&
        isIntegrationEnabled('livePayments') &&
        Boolean(scope);

    if (connected) {
        return (
            <AuthenticatedCustomerPayments
                key={scope}
                session={session}
                scope={scope}
            />
        );
    }

    return (
        <PreviewPaymentWorkspace
            previewAllowed={
                accountPreviewEnabled &&
                session?.isAuthenticated !== true
            }
        />
    );
}

function PreviewPaymentWorkspace({ previewAllowed }) {
    const preview = previewAllowed;

    const invoices = preview ? previewInvoices : [];
    const methods = preview ? previewMethods : [];
    const history = preview ? previewHistory : [];

    const [invoiceId, setInvoiceId] = useState(
        invoices[0]?.id ?? '',
    );

    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState('');
    const [message, setMessage] = useState('');

    const invoice = invoices.find(
        item => item.id === invoiceId,
    );

    const selectedMethod = methods.find(
        item => item.code === method,
    );

    const outstanding = invoices.reduce(
        (sum, item) => sum + item.outstandingMinor,
        0,
    );

    const paid = invoices.reduce(
        (sum, item) => sum + item.paidMinor,
        0,
    );

    const amountError = amount
        ? validateAmount(
            amount,
            invoice?.outstandingMinor,
        )
        : '';

    const paymentMinor = parseAmount(amount);

    function selectInvoice(value) {
        setInvoiceId(value);
        setAmount('');
        setMessage('');
    }

    function submit(event) {
        event.preventDefault();

        const error = validateAmount(
            amount,
            invoice?.outstandingMinor,
        );

        if (error) {
            setMessage(error);
            return;
        }

        if (!selectedMethod) {
            setMessage('Select a payment method.');
            return;
        }

        setMessage(
            'This is a development preview. ' +
            'No payment request has been sent.',
        );
    }

    return (
        <div className="epw">
            <Link
                className="epw-back"
                to="/account/payments"
            >
                <ArrowLeft size={17} />
                Payment history
            </Link>

            <header className="epw-hero">
                <div className="epw-hero-copy">
                    <span className="epw-eyebrow">
                        <Building2 size={15} />
                        ECCOMIIMOS FINANCIAL SERVICES
                    </span>

                    <h1>Payments & billing</h1>

                    <p>
                        Manage your outstanding invoices,
                        review payments and access your
                        financial records.
                    </p>

                    <div className="epw-hero-balance">
                        <span>
                            Outstanding balance
                        </span>

                        <strong>
                            {preview
                                ? formatMoney(outstanding)
                                : 'Unavailable'}
                        </strong>
                    </div>
                </div>

                <div
                    className="epw-hero-art"
                    aria-hidden="true"
                >
                    <Wallet size={96} strokeWidth={1} />
                </div>
            </header>

            <div className="epw-notice" role="status">
                <Info size={20} />

                <div>
                    <strong>
                        {preview
                            ? 'Development preview'
                            : 'Online payments unavailable'}
                    </strong>

                    <p>
                        {preview
                            ? 'All invoices and transactions below are illustrative. No real payments can be made.'
                            : 'Live financial services have not yet been activated.'}
                    </p>
                </div>
            </div>

            <section
                className="epw-stats"
                aria-label="Billing overview"
            >
                <article>
                    <span className="epw-stat-icon">
                        <Wallet size={21} />
                    </span>

                    <div>
                        <span>Total paid</span>

                        <strong>
                            {preview
                                ? formatMoney(paid)
                                : 'Unavailable'}
                        </strong>
                    </div>
                </article>

                <article>
                    <span className="epw-stat-icon">
                        <FileText size={21} />
                    </span>

                    <div>
                        <span>Open invoices</span>

                        <strong>
                            {preview
                                ? invoices.length
                                : 'Unavailable'}
                        </strong>
                    </div>
                </article>

                <article>
                    <span className="epw-stat-icon">
                        <ShieldCheck size={21} />
                    </span>

                    <div>
                        <span>Payment services</span>
                        <strong>Inactive</strong>
                    </div>
                </article>
            </section>

            <div className="epw-checkout-grid">
                <form
                    className="epw-panel"
                    onSubmit={submit}
                >
                    <div className="epw-panel-heading">
                        <span className="epw-step">
                            01
                        </span>

                        <div>
                            <h2>Make a payment</h2>

                            <p>
                                Choose an invoice and
                                payment amount.
                            </p>
                        </div>
                    </div>

                    <div className="epw-field">
                        <label htmlFor="epw-invoice">
                            Select invoice
                        </label>

                        <select
                            id="epw-invoice"
                            value={invoiceId}
                            disabled={!preview}
                            onChange={event =>
                                selectInvoice(
                                    event.target.value,
                                )
                            }
                        >
                            {!invoices.length && (
                                <option value="">
                                    No invoices available
                                </option>
                            )}

                            {invoices.map(item => (
                                <option
                                    key={item.id}
                                    value={item.id}
                                >
                                    {item.reference}
                                    {' - '}
                                    {item.title}
                                </option>
                            ))}
                        </select>
                    </div>

                    {invoice && (
                        <div className="epw-invoice">
                            <strong>
                                {invoice.title}
                            </strong>

                            <div>
                                <span>Invoice total</span>

                                <span>
                                    {formatMoney(
                                        invoice.totalMinor,
                                    )}
                                </span>
                            </div>

                            <div>
                                <span>Previously paid</span>

                                <span>
                                    {formatMoney(
                                        invoice.paidMinor,
                                    )}
                                </span>
                            </div>

                            <div className="epw-due">
                                <span>Outstanding</span>

                                <strong>
                                    {formatMoney(
                                        invoice.outstandingMinor,
                                    )}
                                </strong>
                            </div>
                        </div>
                    )}

                    <div className="epw-field">
                        <label htmlFor="epw-amount">
                            Payment amount
                        </label>

                        <div className="epw-amount">
                            <span>KES</span>

                            <input
                                id="epw-amount"
                                inputMode="decimal"
                                placeholder="0.00"
                                value={amount}
                                disabled={!preview}
                                maxLength={16}
                                aria-invalid={
                                    Boolean(amountError)
                                }
                                onChange={event => {
                                    setAmount(
                                        event.target.value,
                                    );
                                    setMessage('');
                                }}
                            />
                        </div>

                        {amountError && (
                            <span
                                className="epw-error"
                                role="alert"
                            >
                                {amountError}
                            </span>
                        )}

                        <button
                            type="button"
                            className="epw-text-button"
                            disabled={!invoice}
                            onClick={() => {
                                setAmount(
                                    amountInput(
                                        invoice.outstandingMinor,
                                    ),
                                );

                                setMessage('');
                            }}
                        >
                            Pay full outstanding amount
                        </button>
                    </div>

                    <fieldset className="epw-methods">
                        <legend>Payment method</legend>

                        {methods.map(item => {
                            const Icon =
                                methodIcons[item.code];

                            return (
                                <label
                                    key={item.code}
                                    className={
                                        'epw-method ' +
                                        (
                                            method === item.code
                                                ? 'is-selected'
                                                : ''
                                        )
                                    }
                                >
                                    <input
                                        type="radio"
                                        name="payment-method"
                                        value={item.code}
                                        checked={
                                            method === item.code
                                        }
                                        onChange={() => {
                                            setMethod(item.code);
                                            setMessage('');
                                        }}
                                    />

                                    <span className="epw-method-icon">
                                        <Icon size={25} />
                                    </span>

                                    <span className="epw-method-copy">
                                        <strong>
                                            {item.name}
                                        </strong>

                                        <small>
                                            {item.description}
                                        </small>

                                        <small className="epw-inactive">
                                            Not activated
                                        </small>
                                    </span>
                                </label>
                            );
                        })}

                        {!methods.length && (
                            <p>
                                No payment methods
                                are currently available.
                            </p>
                        )}
                    </fieldset>

                    {method === 'mpesa' && (
                        <div className="epw-method-info">
                            <Smartphone size={21} />

                            <p>
                                Once activated, M-Pesa
                                authorization will take
                                place on your phone.
                                Never share your M-Pesa PIN.
                            </p>
                        </div>
                    )}

                    {method === 'card' && (
                        <div className="epw-method-info">
                            <LockKeyhole size={21} />

                            <p>
                                Once activated, card details
                                will be entered only on the
                                payment provider's secure
                                checkout page.
                            </p>
                        </div>
                    )}

                    <button
                        type="submit"
                        className="epw-primary"
                        disabled={
                            !preview ||
                            !invoice ||
                            !selectedMethod ||
                            !paymentMinor ||
                            Boolean(amountError)
                        }
                    >
                        Review preview payment
                        <ArrowRight size={18} />
                    </button>

                    {message && (
                        <div
                            className="epw-message"
                            role="status"
                        >
                            {message}
                        </div>
                    )}
                </form>

                <aside className="epw-summary">
                    <section className="epw-panel">
                        <div className="epw-panel-heading">
                            <span className="epw-step">
                                02
                            </span>

                            <div>
                                <h2>Payment summary</h2>

                                <p>
                                    Review your selection.
                                </p>
                            </div>
                        </div>

                        <dl>
                            <div>
                                <dt>Invoice</dt>

                                <dd>
                                    {invoice?.reference ||
                                        'Not selected'}
                                </dd>
                            </div>

                            <div>
                                <dt>Method</dt>

                                <dd>
                                    {selectedMethod?.name ||
                                        'Not selected'}
                                </dd>
                            </div>

                            <div>
                                <dt>Currency</dt>
                                <dd>KES</dd>
                            </div>

                            <div>
                                <dt>Provider fees</dt>

                                <dd>
                                    Not yet determined
                                </dd>
                            </div>
                        </dl>

                        <div className="epw-summary-total">
                            <span>Selected amount</span>

                            <strong>
                                {formatMoney(
                                    paymentMinor ?? 0,
                                )}
                            </strong>
                        </div>

                        <div className="epw-security">
                            <ShieldCheck size={24} />

                            <div>
                                <strong>
                                    Protected payments
                                </strong>

                                <p>
                                    Payments require
                                    independent provider
                                    confirmation before
                                    financial settlement.
                                </p>
                            </div>
                        </div>
                    </section>

                    <section className="epw-help">
                        <Receipt size={25} />

                        <h3>Need an invoice?</h3>

                        <p>
                            View your billing records
                            and outstanding invoices.
                        </p>

                        <Link to="/account/invoices">
                            View invoices
                            <ArrowRight size={16} />
                        </Link>
                    </section>
                </aside>
            </div>

            <section className="epw-panel epw-history">
                <div className="epw-history-heading">
                    <div>
                        <h2>Recent transactions</h2>

                        <p>
                            Review your payment activity.
                        </p>
                    </div>

                    <Link to="/account/payments">
                        All payments
                        <ArrowRight size={16} />
                    </Link>
                </div>

                {!history.length ? (
                    <p className="epw-empty">
                        No payment records available.
                    </p>
                ) : (
                    <div className="epw-table-scroll">
                        <table>
                            <thead>
                                <tr>
                                    <th>Reference</th>
                                    <th>Invoice</th>
                                    <th>Method</th>
                                    <th>Amount</th>
                                    <th>Status</th>
                                </tr>
                            </thead>

                            <tbody>
                                {history.map(item => (
                                    <tr key={item.id}>
                                        <td>
                                            <strong>
                                                {item.reference}
                                            </strong>

                                            <small>
                                                {item.date}
                                            </small>
                                        </td>

                                        <td>{item.invoice}</td>
                                        <td>{item.method}</td>

                                        <td>
                                            {formatMoney(
                                                item.amountMinor,
                                            )}
                                        </td>

                                        <td>
                                            <span className="epw-status">
                                                {
                                                    paymentStatusLabels[
                                                        item.status
                                                    ]
                                                }
                                            </span>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}