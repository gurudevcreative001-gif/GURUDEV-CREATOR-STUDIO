import type {
  ServiceCategoryConfig,
  ServiceIconKey,
  ServiceItem,
} from '../types/design.ts';
import {
  DEFAULT_PLATFORM_CATEGORIES,
  PLATFORM_CATEGORY_IDS,
} from '../utils/categoryUtils.ts';

export const FIVE_MAIN_CATEGORY_IDS = {
  INSTAGRAM: PLATFORM_CATEGORY_IDS.INSTAGRAM,
  VIDEO_EDITING: PLATFORM_CATEGORY_IDS.VIDEO_EDITING,
  DESIGNING: PLATFORM_CATEGORY_IDS.DESIGNING,
  SHOOTING: PLATFORM_CATEGORY_IDS.SHOOTING,
  DIGITAL_MARKETING_BUSINESS: PLATFORM_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
} as const;

export const FIVE_MAIN_CATEGORIES: ServiceCategoryConfig[] =
  DEFAULT_PLATFORM_CATEGORIES.map((c) => ({ ...c }));

interface SeedSubServiceDef {
  id: string;
  name: string;
  categoryId: string;
  category: string;
  iconKey: ServiceIconKey;
  description: string;
}

const RAW_SUB_SERVICES: SeedSubServiceDef[] = [
  // =========================================================================
  // 1. Instagram Services (4)
  // =========================================================================
  {
    id: 'smd-instagram-post-design',
    name: 'Instagram Post Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.INSTAGRAM,
    category: 'Instagram Services',
    iconKey: 'instagram',
    description: 'Eye-catching custom Instagram feed post design for brands and creators.',
  },
  {
    id: 'smd-instagram-story-design',
    name: 'Instagram Story Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.INSTAGRAM,
    category: 'Instagram Services',
    iconKey: 'instagram',
    description: 'Vertical 9:16 Instagram story creatives built for engagement and clicks.',
  },
  {
    id: 'smd-instagram-highlight-cover',
    name: 'Instagram Highlight Cover',
    categoryId: FIVE_MAIN_CATEGORY_IDS.INSTAGRAM,
    category: 'Instagram Services',
    iconKey: 'instagram',
    description: 'Clean matching highlight cover icons for a cohesive Instagram profile.',
  },
  {
    id: 'smd-instagram-carousel-design',
    name: 'Instagram Carousel Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.INSTAGRAM,
    category: 'Instagram Services',
    iconKey: 'instagram',
    description: 'Multi-slide swipeable carousel graphics that drive saves and shares.',
  },

  // =========================================================================
  // 2. Video Editing Services (16)
  // =========================================================================
  {
    id: 'vid-instagram-reels-editing',
    name: 'Instagram Reels Editing',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'reels',
    description: 'Dynamic Instagram Reels with beat sync, smooth transitions, and captions.',
  },
  {
    id: 'vid-facebook-reels-editing',
    name: 'Facebook Reels Editing',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'facebook',
    description: 'Engaging vertical Facebook Reels edited for strong watch time and reach.',
  },
  {
    id: 'vid-youtube-shorts-editing',
    name: 'YouTube Shorts Editing',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'shorts',
    description: 'Fast-paced YouTube Shorts with hooks, animated subtitles, and sound design.',
  },
  {
    id: 'vid-youtube-full-video-editing',
    name: 'YouTube Full Video Editing',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'youtube',
    description: 'Long-form YouTube editing with pacing, B-roll, titles, color, and audio polish.',
  },
  {
    id: 'vid-wedding-highlights-editing',
    name: 'Wedding Highlights Editing',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'wedding',
    description: 'Cinematic wedding highlight films with emotional music and color grading.',
  },
  {
    id: 'vid-wedding-teaser-editing',
    name: 'Wedding Teaser Editing',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'wedding',
    description: 'High-energy short wedding teaser cut for Instagram, YouTube, and WhatsApp.',
  },
  {
    id: 'vid-birthday-video-editing',
    name: 'Birthday Video Editing',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'birthday',
    description: 'Memorable birthday montage and celebration videos with custom titles and music.',
  },
  {
    id: 'vid-anniversary-video-editing',
    name: 'Anniversary Video Editing',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'anniversary',
    description: 'Warm, cinematic anniversary tribute videos with smooth transitions.',
  },
  {
    id: 'vid-engagement-video-editing',
    name: 'Engagement Video Editing',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'wedding',
    description: 'Stylish ring ceremony and engagement highlight edits ready to share.',
  },
  {
    id: 'vid-pre-wedding-video-editing',
    name: 'Pre-Wedding Video Editing',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'wedding',
    description: 'Romantic pre-wedding story films with slow-motion cuts and rich tones.',
  },
  {
    id: 'vid-invitation-video-editing',
    name: 'Invitation Video Editing',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'video',
    description: 'Animated digital invitation videos for weddings, engagements, and events.',
  },
  {
    id: 'vid-festival-video-editing',
    name: 'Festival Video Editing',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'video',
    description: 'Festive greeting and promo videos tailored for brands and families.',
  },
  {
    id: 'vid-photo-slideshow-video',
    name: 'Photo Slideshow Video',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'video',
    description: 'Clean photo-to-video slideshows with music sync and smooth motion.',
  },
  {
    id: 'vid-cinematic-status-video',
    name: 'Cinematic Status Video',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'status',
    description: 'Short lyrical and cinematic status videos formatted for WhatsApp and Reels.',
  },
  {
    id: 'vid-business-promotional-video',
    name: 'Business Promotional Video',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'video',
    description: 'Commercial promo videos highlighting your products, services, and offers.',
  },
  {
    id: 'vid-gujarati-ai-voiceover-video',
    name: 'Gujarati AI Voiceover Video',
    categoryId: FIVE_MAIN_CATEGORY_IDS.VIDEO_EDITING,
    category: 'Video Editing Services',
    iconKey: 'video',
    description: 'Professional Gujarati voiceover videos synced with visuals, music, and captions.',
  },

  // =========================================================================
  // 3. Designing Services (28)
  // =========================================================================
  {
    id: 'smd-facebook-post-design',
    name: 'Facebook Post Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'facebook',
    description: 'Scroll-stopping Facebook page posts for offers, updates, and promotions.',
  },
  {
    id: 'smd-facebook-cover-design',
    name: 'Facebook Cover Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'facebook',
    description: 'Professional branded Facebook page cover banner sized for desktop and mobile.',
  },
  {
    id: 'smd-whatsapp-status-design',
    name: 'WhatsApp Status Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'whatsapp',
    description: 'Share-ready WhatsApp status graphics for announcements and daily wishes.',
  },
  {
    id: 'smd-whatsapp-business-poster',
    name: 'WhatsApp Business Poster',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'whatsapp',
    description: 'Crisp promotional posters formatted for WhatsApp Business broadcasts and groups.',
  },
  {
    id: 'smd-festival-poster-design',
    name: 'Festival Poster Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'design',
    description: 'Vibrant Gujarati, Hindi, and English festival posters with your brand logo.',
  },
  {
    id: 'smd-birthday-poster-design',
    name: 'Birthday Poster Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'birthday',
    description: 'Personalized birthday wish posters with modern layouts and photo blending.',
  },
  {
    id: 'smd-anniversary-poster-design',
    name: 'Anniversary Poster Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'anniversary',
    description: 'Elegant wedding and milestone anniversary celebration posters.',
  },
  {
    id: 'smd-wedding-invitation-design',
    name: 'Wedding Invitation Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'wedding',
    description: 'Royal digital wedding invitation cards ready to share on WhatsApp and social media.',
  },
  {
    id: 'smd-business-promotion-poster',
    name: 'Business Promotion Poster',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'design',
    description: 'High-impact business advertisement posters designed to generate inquiries.',
  },
  {
    id: 'smd-offer-discount-banner',
    name: 'Offer & Discount Banner',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'design',
    description: 'Bold sale, festive discount, and limited-time offer banners.',
  },
  {
    id: 'smd-youtube-thumbnail-design',
    name: 'YouTube Thumbnail Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'youtube',
    description: 'High-CTR YouTube thumbnails crafted with bold typography and visual contrast.',
  },
  {
    id: 'smd-youtube-channel-banner',
    name: 'YouTube Channel Banner',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'youtube',
    description: 'Clean YouTube channel art aligned across TV, desktop, and mobile safe zones.',
  },
  {
    id: 'lb-business-logo-design',
    name: 'Business Logo Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Custom original logo crafted for shops, startups, and established businesses.',
  },
  {
    id: 'lb-3d-logo-design',
    name: '3D Logo Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Bold metallic and dimensional 3D logo presentation for standout brand recall.',
  },
  {
    id: 'lb-premium-logo-design',
    name: 'Premium Logo Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Signature luxury brand mark with refined typography and high-resolution files.',
  },
  {
    id: 'lb-minimal-logo-design',
    name: 'Minimal Logo Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Timeless clean geometric logo that stays sharp across print and digital.',
  },
  {
    id: 'lb-text-logo-design',
    name: 'Text Logo Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Distinctive wordmark and custom typography logo for modern brands.',
  },
  {
    id: 'lb-instagram-profile-logo',
    name: 'Instagram Profile Logo',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Circular-safe crisp profile logo made specifically for Instagram creator pages.',
  },
  {
    id: 'lb-youtube-channel-logo',
    name: 'YouTube Channel Logo',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Recognizable creator emblem and monogram built for YouTube channel branding.',
  },
  {
    id: 'lb-business-visiting-card',
    name: 'Business Visiting Card',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Print-ready front and back visiting card layout with crisp contact hierarchy.',
  },
  {
    id: 'lb-digital-visiting-card',
    name: 'Digital Visiting Card',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Interactive shareable digital business card for WhatsApp and quick networking.',
  },
  {
    id: 'lb-letterhead-design',
    name: 'Letterhead Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Official company letterhead layout ready for billing, proposals, and print.',
  },
  {
    id: 'lb-id-card-design',
    name: 'ID Card Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Branded staff, student, and event ID card designs ready for printing.',
  },
  {
    id: 'lb-business-brochure',
    name: 'Business Brochure',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Tri-fold or bi-fold company brochures detailing your services and strengths.',
  },
  {
    id: 'lb-product-label-design',
    name: 'Product Label Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Retail-ready jar, bottle, and pouch labels designed for shelf appeal.',
  },
  {
    id: 'lb-packaging-design',
    name: 'Packaging Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Custom box, bag, and sleeve packaging artwork with print dieline accuracy.',
  },
  {
    id: 'lb-brand-identity-design',
    name: 'Brand Identity Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Complete visual identity system covering colors, typography, and brand tone.',
  },
  {
    id: 'lb-brand-kit-design',
    name: 'Brand Kit Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DESIGNING,
    category: 'Designing Services',
    iconKey: 'branding',
    description: 'Ready-to-use brand kit with logo variants, palette, fonts, and templates.',
  },

  // =========================================================================
  // 4. Shooting Service (6)
  // =========================================================================
  {
    id: 'shoot-pre-wedding',
    name: 'Pre-Wedding Photography & Shoot',
    categoryId: FIVE_MAIN_CATEGORY_IDS.SHOOTING,
    category: 'Shooting Service',
    iconKey: 'wedding',
    description: 'Scenic outdoor and studio pre-wedding couple photography and video coverage.',
  },
  {
    id: 'shoot-wedding-candid',
    name: 'Wedding Candid & Traditional Shooting',
    categoryId: FIVE_MAIN_CATEGORY_IDS.SHOOTING,
    category: 'Shooting Service',
    iconKey: 'wedding',
    description: 'Complete wedding ceremony candid photography and cinematic video shooting.',
  },
  {
    id: 'shoot-reels-creator',
    name: 'Reels & Influencer Video Shooting',
    categoryId: FIVE_MAIN_CATEGORY_IDS.SHOOTING,
    category: 'Shooting Service',
    iconKey: 'reels',
    description: 'High-frame-rate vertical Reels & brand promo video shooting on gimbal.',
  },
  {
    id: 'shoot-drone-aerial',
    name: 'Drone Aerial Photography & Videography',
    categoryId: FIVE_MAIN_CATEGORY_IDS.SHOOTING,
    category: 'Shooting Service',
    iconKey: 'video',
    description: 'Crisp 4K aerial drone coverage for weddings, real estate, and outdoor events.',
  },
  {
    id: 'shoot-product-commercial',
    name: 'Product & Brand Portfolio Shooting',
    categoryId: FIVE_MAIN_CATEGORY_IDS.SHOOTING,
    category: 'Shooting Service',
    iconKey: 'design',
    description: 'Studio lighting commercial product shoots for e-commerce, menus, and catalogues.',
  },
  {
    id: 'shoot-event-birthday',
    name: 'Event & Celebration Coverage Shoot',
    categoryId: FIVE_MAIN_CATEGORY_IDS.SHOOTING,
    category: 'Shooting Service',
    iconKey: 'birthday',
    description: 'Full photo and video shooting for birthdays, engagements, inaugurations & functions.',
  },

  // =========================================================================
  // 5. Digital Marketing & Creative Business (29)
  // =========================================================================
  {
    id: 'dm-instagram-account-management',
    name: 'Instagram Account Management',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'Consistent posting, captioning, hashtag research, and Instagram growth support.',
  },
  {
    id: 'dm-facebook-page-management',
    name: 'Facebook Page Management',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'Complete Facebook page publishing, optimization, and audience engagement.',
  },
  {
    id: 'dm-social-media-post-management',
    name: 'Social Media Post Management',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'Scheduled daily/weekly post publishing across your active social channels.',
  },
  {
    id: 'dm-social-media-content-planning',
    name: 'Social Media Content Planning',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'Structured monthly content calendars with post ideas, hooks, and festival dates.',
  },
  {
    id: 'dm-business-profile-setup',
    name: 'Business Profile Setup',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'End-to-end professional business profile setup with contact and branding details.',
  },
  {
    id: 'dm-instagram-bio-optimization',
    name: 'Instagram Bio Optimization',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'Conversion-focused bio, CTA links, highlights, and profile keyword tuning.',
  },
  {
    id: 'dm-instagram-page-setup',
    name: 'Instagram Page Setup',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'New Instagram business page setup with profile look, buttons, and categories.',
  },
  {
    id: 'dm-facebook-page-setup',
    name: 'Facebook Page Setup',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'Verified-ready Facebook business page setup with cover, info, and messaging.',
  },
  {
    id: 'dm-social-media-promotion-strategy',
    name: 'Social Media Promotion Strategy',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'Actionable growth and reach roadmap tailored to your audience and niche.',
  },
  {
    id: 'dm-advertising-creative-design',
    name: 'Advertising Creative Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'High-converting ad banners and creative sets for paid social campaigns.',
  },
  {
    id: 'dm-google-business-profile-setup',
    name: 'Google Business Profile Setup',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'Google Maps and local business listing setup to boost nearby customer calls.',
  },
  {
    id: 'dm-digital-marketing-consultation',
    name: 'Digital Marketing Consultation',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'One-on-one digital strategy consultation to improve online visibility and leads.',
  },
  {
    id: 'dm-business-online-promotion',
    name: 'Business Online Promotion',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'Coordinated digital promotion packages to reach local and online buyers.',
  },
  {
    id: 'dm-social-media-campaign-design',
    name: 'Social Media Campaign Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'marketing',
    description: 'Unified visual campaign creatives for product launches and seasonal promotions.',
  },
  {
    id: 'web-business-website-design',
    name: 'Business Website Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Responsive mobile-first website designed to showcase your business and convert leads.',
  },
  {
    id: 'web-portfolio-website-design',
    name: 'Portfolio Website Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Modern showcase portfolio website for creators, photographers, and freelancers.',
  },
  {
    id: 'web-ecommerce-website-design',
    name: 'E-Commerce Website Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Online store with product listings, cart flow, and smooth mobile checkout.',
  },
  {
    id: 'web-personal-website-design',
    name: 'Personal Website Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Clean personal brand site highlighting your profile, achievements, and contact.',
  },
  {
    id: 'web-landing-page-design',
    name: 'Landing Page Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Focused single-page campaign site crafted for ads, offers, and lead capture.',
  },
  {
    id: 'web-website-redesign',
    name: 'Website Redesign',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Refresh an outdated website with faster layout, modern UI, and mobile polish.',
  },
  {
    id: 'web-website-maintenance',
    name: 'Website Maintenance',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Ongoing content updates, bug fixes, backups, and performance care.',
  },
  {
    id: 'web-pwa-app-development',
    name: 'PWA App Development',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Installable Progressive Web App with smooth app-like mobile experience.',
  },
  {
    id: 'web-digital-business-card',
    name: 'Digital Business Card',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'One-link web business card with call, WhatsApp, map, and portfolio buttons.',
  },
  {
    id: 'web-online-service-booking-website',
    name: 'Online Service Booking Website',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Service booking website letting customers choose services and request slots.',
  },
  {
    id: 'web-online-order-website',
    name: 'Online Order Website',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Direct online ordering portal with clean order confirmation and tracking flow.',
  },
  {
    id: 'web-business-catalogue-design',
    name: 'Business Catalogue Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Structured print and PDF business catalogue displaying your full range clearly.',
  },
  {
    id: 'web-digital-product-catalogue',
    name: 'Digital Product Catalogue',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Mobile-friendly shareable digital catalogue for quick customer browsing.',
  },
  {
    id: 'web-website-banner-design',
    name: 'Website Banner Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Crisp hero and promo web banners sized for desktop and mobile screens.',
  },
  {
    id: 'web-website-content-design',
    name: 'Website Content Design',
    categoryId: FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS,
    category: 'Digital Marketing & Creative Business',
    iconKey: 'website',
    description: 'Structured page copy, visual section graphics, and conversion-ready content layout.',
  },
];

export const SEVENTY_SEVEN_SUB_SERVICES: ServiceItem[] = RAW_SUB_SERVICES.map(
  (def, index) => ({
    id: def.id,
    serviceId: def.id,
    name: def.name,
    serviceName: def.name,
    categoryId: def.categoryId,
    category: def.category,
    iconKey: def.iconKey,
    price: 0,
    originalPrice: 0,
    discountedPrice: 0,
    discountType: 'none',
    discountValue: 0,
    customOfferPrice: null,
    offerEnabled: false,
    offerStartDate: '',
    offerEndDate: '',
    specialOfferBadge: '',
    description: def.description,
    imageUrl: '',
    photos: [],
    enabled: true,
    isActive: true,
    status: 'active',
    orderEnabled: true,
    displayOrder: index + 1,
    turnaround: 'Confirm on Order',
    deliverables: ['High-resolution delivery', 'Admin-confirmed timeline'],
    features: [],
  })
);

export interface NonDestructiveCatalogSyncPlan {
  nextCategories: ServiceCategoryConfig[];
  servicesToAdd: ServiceItem[];
  preservedServiceCount: number;
  disabledLegacyCategoryCount: number;
  newCategoryCount: number;
}

function findMatchingExistingMainCategory(
  template: ServiceCategoryConfig,
  existingCategories: ServiceCategoryConfig[],
  usedExistingIds: Set<string>
): ServiceCategoryConfig | undefined {
  const byId = existingCategories.find(
    (c) => !usedExistingIds.has(c.id) && c.id === template.id
  );
  if (byId) return byId;

  const targetLower = template.name.trim().toLowerCase();
  const byName = existingCategories.find(
    (c) => !usedExistingIds.has(c.id) && c.name.trim().toLowerCase() === targetLower
  );
  if (byName) return byName;

  if (template.id === FIVE_MAIN_CATEGORY_IDS.SHOOTING) {
    return existingCategories.find(
      (c) =>
        !usedExistingIds.has(c.id) &&
        (c.id.toLowerCase().startsWith('cat-shooting') ||
          c.name.toLowerCase().includes('shooting'))
    );
  }

  if (template.id === FIVE_MAIN_CATEGORY_IDS.DESIGNING) {
    return existingCategories.find(
      (c) =>
        !usedExistingIds.has(c.id) &&
        (c.name.trim().toLowerCase() === 'other designing services' ||
          c.name.trim().toLowerCase() === 'other design services' ||
          c.id === 'cat-logo-branding')
    );
  }

  if (template.id === FIVE_MAIN_CATEGORY_IDS.DIGITAL_MARKETING_BUSINESS) {
    return existingCategories.find(
      (c) =>
        !usedExistingIds.has(c.id) &&
        (c.name.trim().toLowerCase().includes('digital marketing') ||
          c.id === 'cat-digital-marketing' ||
          c.id === 'cat-website-creative')
    );
  }

  return undefined;
}

/**
 * Builds a strictly non-destructive sync plan for the 5 Main Categories & their Sub-Services.
 * - Never deletes any existing category, service, order, or customer record.
 * - Never overwrites Admin-set prices, discounts, logos, descriptions, custom Shooting IDs, or orderEnabled flags.
 * - Disables extra legacy categories on Home Screen so the 5 Main Categories are cleanly shown.
 */
export function buildNonDestructiveCatalogSync(
  existingCategories: ServiceCategoryConfig[],
  existingServices: ServiceItem[]
): NonDestructiveCatalogSyncPlan {
  const usedExistingIds = new Set<string>();
  let newCategoryCount = 0;

  const syncedFive: ServiceCategoryConfig[] = FIVE_MAIN_CATEGORIES.map((template, idx) => {
    const match = findMatchingExistingMainCategory(
      template,
      existingCategories,
      usedExistingIds
    );
    if (match) {
      usedExistingIds.add(match.id);
      const keepCustomShootingId =
        template.id === FIVE_MAIN_CATEGORY_IDS.SHOOTING &&
        match.id.toLowerCase().startsWith('cat-shooting')
          ? match.id
          : template.id;
      return {
        ...match,
        id: keepCustomShootingId,
        name: template.name,
        description: match.description?.trim() ? match.description : template.description,
        logoUrl: match.logoUrl?.trim() ? match.logoUrl : template.logoUrl || '',
        iconKey: match.iconKey && match.iconKey !== 'custom' ? match.iconKey : template.iconKey,
        enabled: true,
        displayOrder: idx + 1,
      };
    }
    newCategoryCount += 1;
    return {
      ...template,
      enabled: true,
      displayOrder: idx + 1,
    };
  });

  const resolvedShootingCatId =
    syncedFive.find((c) => c.name === 'Shooting Service')?.id ||
    FIVE_MAIN_CATEGORY_IDS.SHOOTING;
  const activeSyncedIds = new Set(syncedFive.map((c) => c.id));

  // Preserve extra legacy categories as disabled (never deleted) while respecting MAX_CATEGORIES (10)
  const preservedLegacy: ServiceCategoryConfig[] = [];
  let disabledLegacyCategoryCount = 0;
  for (const cat of existingCategories) {
    if (activeSyncedIds.has(cat.id) || usedExistingIds.has(cat.id)) continue;
    if (preservedLegacy.length + syncedFive.length >= 10) break;
    if (cat.enabled !== false) disabledLegacyCategoryCount += 1;
    preservedLegacy.push({
      ...cat,
      enabled: false,
      displayOrder: syncedFive.length + preservedLegacy.length + 1,
    });
  }

  const existingServiceIds = new Set(existingServices.map((s) => String(s.id || '').trim()));
  const existingServiceKeys = new Set(
    existingServices.map(
      (s) =>
        `${String(s.categoryId || '').trim().toLowerCase()}::${String(s.name || '').trim().toLowerCase()}`
    )
  );

  const servicesToAdd: ServiceItem[] = [];
  let preservedServiceCount = 0;

  for (const svc of SEVENTY_SEVEN_SUB_SERVICES) {
    const targetCategoryId =
      svc.categoryId === FIVE_MAIN_CATEGORY_IDS.SHOOTING
        ? resolvedShootingCatId
        : svc.categoryId;
    const key = `${String(targetCategoryId || '').toLowerCase()}::${svc.name.trim().toLowerCase()}`;
    if (existingServiceIds.has(svc.id) || existingServiceKeys.has(key)) {
      preservedServiceCount += 1;
      continue;
    }
    servicesToAdd.push({
      ...svc,
      categoryId: targetCategoryId,
      displayOrder: existingServices.length + servicesToAdd.length + 1,
    });
  }

  return {
    nextCategories: [...syncedFive, ...preservedLegacy],
    servicesToAdd,
    preservedServiceCount,
    disabledLegacyCategoryCount,
    newCategoryCount,
  };
}
