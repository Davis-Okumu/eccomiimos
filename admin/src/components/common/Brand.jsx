import { Building2 } from 'lucide-react';

import './Brand.css';

export default function Brand({
    compact = false,
    light = false,
}) {
    return (
        <div
            className={`admin-brand ${
                light ? 'admin-brand--light' : ''
            }`}
            aria-label="ECCOMIIMOS Administration"
        >
            <div className="admin-brand__symbol">
                <Building2 size={25} strokeWidth={1.5} />
            </div>

            {!compact && (
                <div>
                    <strong>ECCOMIIMOS</strong>
                    <small>Administration</small>
                </div>
            )}
        </div>
    );
}
