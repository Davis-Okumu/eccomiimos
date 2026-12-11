import './StatusBadge.css';

const tones = {
    active: 'success',
    published: 'success',
    completed: 'success',
    paid: 'success',
    confirmed: 'success',
    available: 'success',

    pending: 'warning',
    reserved: 'warning',
    ongoing: 'warning',
    unpaid: 'warning',

    cancelled: 'danger',
    rejected: 'danger',
    failed: 'danger',

    draft: 'neutral',
    archived: 'neutral',
    sold: 'neutral',

    new: 'info',
    issued: 'info',
};

export default function StatusBadge({ status }) {
    const value = String(status || 'unknown').toLowerCase();
    const tone = tones[value] || 'neutral';

    return (
        <span className={`admin-status admin-status--${tone}`}>
            <span aria-hidden="true" />
            {value.replaceAll('_', ' ')}
        </span>
    );
}
