import { Link } from 'react-router-dom';
import { ArrowUpRight, ArrowRight, MapPin } from 'lucide-react';

import Brand from '../common/Brand.jsx';

import {
    LEGAL_NAVIGATION,
} from '../../constants/site.constants.js';

import './Footer.css';

const links = [
    {
        title: 'Explore',
        items: [
            ['Properties', '/properties'],
            ['Construction', '/construction'],
            ['Our Projects', '/projects'],
            ['About Us', '/about'],
            ['Insights', '/blog'],
        ],
    },
    {
        title: 'Properties',
        items: [
            ['Residential Homes', '/properties?type=house'],
            ['Apartments', '/properties?type=apartment'],
            ['Commercial Spaces', '/properties?type=commercial'],
            ['Land & Plots', '/properties?type=land'],
        ],
    },
    {
        title: 'Support',
        items: [
            ['Contact Us', '/contact'],
            ['Frequently Asked Questions', '/faqs'],
            ['Customer Account', '/login'],
            ['Request a Consultation', '/contact?subject=consultation'],
        ],
    },
];

export default function Footer() {
    return (
        <footer className="site-footer">
            <div className="container">
                <div className="footer-intro">
                    <div>
                        <span className="eyebrow">Start a conversation</span>
                        <h2>Let's create something<br />exceptional.</h2>
                    </div>

                    <Link to="/contact" className="footer-contact-link">
                        Get in touch
                        <ArrowUpRight size={24} />
                    </Link>
                </div>

                <div className="footer-grid">
                    <div className="footer-company">
                        <Brand light />

                        <p>
                            Real estate and construction solutions
                            built around your vision.
                        </p>

                        <span className="footer-location">
                            <MapPin size={17} />
                            Kenya
                        </span>
                    </div>

                    {links.map(group => (
                        <div className="footer-links" key={group.title}>
                            <h3>{group.title}</h3>

                            {group.items.map(([label, path]) => (
                                <Link key={path} to={path}>
                                    {label}
                                </Link>
                            ))}
                        </div>
                    ))}
                </div>

                <div className="footer-bottom">
                    <p>
                        &copy; {new Date().getFullYear()} ECCOMIIMOS.
                        All rights reserved.
                    </p>

                    <div className="footer-legal">
                        {LEGAL_NAVIGATION.map(item => (
                            <Link key={item.path} to={item.path}>
                                {item.label}
                            </Link>
                        ))}
                    </div>

                    <button
                        className="footer-top"
                        type="button"
                        onClick={() => window.scrollTo({
                            top: 0,
                            behavior: 'smooth',
                        })}
                    >
                        Back to top
                        <ArrowRight size={16} />
                    </button>
                </div>
            </div>
        </footer>
    );
}
