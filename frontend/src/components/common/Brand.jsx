import { Link } from 'react-router-dom';
import './Brand.css';

export default function Brand({ light = false }) {
    return (
        <Link
            to="/"
            className={`brand ${light ? 'brand--light' : ''}`}
            aria-label="ECCOMIIMOS home"
        >
            <svg
                viewBox="0 0 48 48"
                fill="none"
                className="brand__mark"
                aria-hidden="true"
            >
                <path
                    d="M5 40V20L24 5L43 20V40M14 40V23L24 15L34 23V40M24 15V40M5 40H43"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinejoin="round"
                />
            </svg>

            <span className="brand__text">
                <strong>ECCOMIIMOS</strong>
                <small>REAL ESTATE & CONSTRUCTION</small>
            </span>
        </Link>
    );
}
