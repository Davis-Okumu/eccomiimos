import './Management.css';

export default function ManagementStats({ items }) {
    return (
        <div className="management-stats">
            {items.map(item => (
                <div
                    className="management-stat"
                    key={item.label}
                >
                    {item.icon && (
                        <div className="management-stat__icon">
                            <item.icon size={21} strokeWidth={1.6} />
                        </div>
                    )}

                    <span>{item.label}</span>
                    <strong>{item.value ?? '-'}</strong>
                </div>
            ))}
        </div>
    );
}
