import HeroSection from './HeroSection.jsx';
import PropertySearch from './PropertySearch.jsx';
import FeaturedProperties from './FeaturedProperties.jsx';
import AboutSection from './AboutSection.jsx';
import ServicesSection from './ServicesSection.jsx';
import FeaturedProjects from './FeaturedProjects.jsx';
import WhyChooseUs from './WhyChooseUs.jsx';
import TestimonialsSection from './TestimonialsSection.jsx';
import InsightsSection from './InsightsSection.jsx';
import ConsultationSection from './ConsultationSection.jsx';

import { usePageTitle } from '../../hooks/usePageTitle.js';

import './HomePage.css';

export default function HomePage() {
    usePageTitle('Real Estate & Construction');

    return (
        <div className="home-page">
            <HeroSection />
            <PropertySearch />
            <FeaturedProperties />
            <AboutSection />
            <ServicesSection />
            <FeaturedProjects />
            <WhyChooseUs />
            <TestimonialsSection />
            <InsightsSection />
            <ConsultationSection />
        </div>
    );
}
