/**
 * Share links for an event: Facebook, X, LinkedIn, Bluesky and email.
 *
 * Settings > Share On chooses which are offered (some sites will not link to
 * one network or another). The site setting arrives as a comma-separated
 * string, because wp_localize_script() casts values to strings. The event's
 * own page builds the same links in PHP (src/ShareLinks.php), in the same
 * order. Shared by the public calendar and the admin calendar.
 */
import { __ } from '@wordpress/i18n';

/** Every network, in the order they are shown. Mirrors ShareLinks::NETWORKS. */
export const SHARE_NETWORKS = ['facebook', 'x', 'linkedin', 'bluesky', 'email'];

/**
 * The networks a site offers.
 *
 * @param {string|null|undefined} value Comma-separated names; unset means all.
 * @returns {string[]} Known networks only, in display order.
 */
export const parseShareNetworks = (value) => {
    if (value === undefined || value === null) return [...SHARE_NETWORKS];
    const chosen = String(value).split(',').map((s) => s.trim());
    return SHARE_NETWORKS.filter((n) => chosen.includes(n));
};

/**
 * The share link for one network.
 *
 * @param {string} network One of SHARE_NETWORKS.
 * @param {string} title   The event's name.
 * @param {string} url     The event's page.
 * @returns {string} The link, or '' for a network it does not know.
 */
export const shareUrl = (network, title, url) => {
    const t = encodeURIComponent(title);
    const u = encodeURIComponent(url);
    switch (network) {
        case 'facebook':
            return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
        case 'x':
            return `https://x.com/intent/tweet?text=${t}&url=${u}`;
        case 'linkedin':
            return `https://www.linkedin.com/sharing/share-offsite/?url=${u}`;
        case 'bluesky':
            // Bluesky's compose intent takes one text field; the link in it
            // becomes the post's preview card, from the page's Open Graph tags.
            return `https://bsky.app/intent/compose?text=${encodeURIComponent(`${title} ${url}`)}`;
        case 'email':
            return `mailto:?subject=${t}&body=${u}`;
        default:
            return '';
    }
};

const LABELS = {
    facebook: 'Facebook',
    x: 'X',
    linkedin: 'LinkedIn',
    bluesky: 'Bluesky',
};

/**
 * The popup's "Share:" line.
 *
 * @param {{ title?: string, raw?: { eventUrl?: string } }} event
 * @param {string[]} [networks] Which to offer; defaults to the site setting.
 * @returns {string} HTML, or '' when there is no page or no network to offer.
 */
export const buildShareLinks = (event, networks = parseShareNetworks(window.webcalApiSettings?.shareNetworks)) => {
    const eventUrl = event.raw?.eventUrl;
    if (!eventUrl || networks.length === 0) return '';
    const title = event.title || '';
    const linkStyle = 'color:#2271b1;text-decoration:underline;font-size:11px;margin-right:10px;font-weight:500';

    const links = networks.map((network) => {
        const href = shareUrl(network, title, eventUrl);
        if (!href) return '';
        if (network === 'email') {
            return `<a href="${href}" style="${linkStyle}">${__('Email', 'agenticdaisy-calendar')}</a>`;
        }
        return `<a href="${href}" target="_blank" rel="noopener noreferrer" style="${linkStyle}">${LABELS[network]}</a>`;
    }).join('');

    return `<div style="margin-top:4px"><span style="font-size:11px;color:#50575e;margin-right:6px;font-weight:500">${__('Share:', 'agenticdaisy-calendar')}</span>${links}</div>`;
};
