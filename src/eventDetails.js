/**
 * The event's details beyond its title, time, description and location:
 * categories, venue, organizer, custom fields and attachments.
 *
 * The event form has had all of these for a long time, and the event's own
 * page showed them, but the popups and the List and Upcoming Events views
 * left them out (wordpress.org support, "Online URL not appearing in popup":
 * "I wonder if there are other fields that don't appear in the popup"). They
 * all use this, so they show the same rows in the same order as the event
 * page. Shared by the public calendar and the admin calendar.
 *
 * Everything here comes from the REST API, which only ever sends an event
 * the viewer may read. All of it is escaped: venue, organizer and custom
 * field values are typed by editors, or imported from other calendars.
 */
import { __, sprintf } from '@wordpress/i18n';

const escapeHtml = (text) => String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const text = (value) => (typeof value === 'string' ? value.trim() : (value == null ? '' : String(value).trim()));

/** A web link, or '' for anything that is not http(s). */
const webHref = (value) => {
    const url = text(value);
    return /^https?:\/\//i.test(url) ? url : '';
};

/**
 * An email address, entity-encoded as the event page does with
 * antispambot(): it still works for a reader, and reads as gibberish to a
 * naive harvester.
 */
const obscureEmail = (email) => escapeHtml(email).replace(/@/g, '&#64;').replace(/\./g, '&#46;');

const outLink = (href, label) => `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${label} &#x2197;</a>`;

/**
 * A venue's address on one line: "12 Main St, Portland, OR 97201, USA".
 * SingleEventPage::venue_address_line() writes the same line on the event page.
 *
 * @param {?Object} venue The event's venue from the REST API.
 * @return {string} The address, or ''.
 */
export const venueAddressLine = (venue) => {
    if (!venue) return '';
    const region = [text(venue.state), text(venue.zip)].filter(Boolean).join(' ');
    return [text(venue.address), text(venue.city), region, text(venue.country)].filter(Boolean).join(', ');
};

/**
 * A map link for a venue, for an event with nothing typed in Location (the
 * popups already map a Location). Settings > Map Provider "None" has none.
 *
 * @param {?Object} venue The event's venue from the REST API.
 * @return {string} HTML, or ''.
 */
export const venueMapLinkHtml = (venue) => {
    const settings = window.webcalApiSettings || {};
    if (!venue || settings.mapProvider === 'none') return '';
    const hasPoint = typeof venue.latitude === 'number' && typeof venue.longitude === 'number';
    const query = venueAddressLine(venue) || (hasPoint ? `${venue.latitude},${venue.longitude}` : '');
    if (!query) return '';
    const encoded = encodeURIComponent(query);
    if (settings.mapProvider === 'google' && settings.googleMapsApiKey) {
        return outLink(`https://www.google.com/maps/search/?api=1&query=${encoded}`, escapeHtml(__('View on Google Maps', 'agenticdaisy-calendar')));
    }
    return outLink(`https://www.openstreetmap.org/search?query=${encoded}`, escapeHtml(__('View on OpenStreetMap', 'agenticdaisy-calendar')));
};

const categoriesHtml = (event) => {
    const named = (Array.isArray(event.categories) ? event.categories : []).filter((c) => text(c?.name));
    if (named.length === 0) return '';
    const chips = named.map((c) => {
        const color = /^#[0-9a-f]{3,8}$/i.test(text(c.color)) ? text(c.color) : '#0073aa';
        return '<span class="webcal-event-details__category" style="display:inline-flex;align-items:center;margin:0 10px 0 0">'
            + `<span style="width:8px;height:8px;border-radius:50%;background:${color};margin-right:4px;display:inline-block"></span>`
            + `${escapeHtml(text(c.name))}</span>`;
    }).join('');
    return `<div class="webcal-event-details__categories">${chips}</div>`;
};

const venueHtml = (event) => {
    const venue = event.venue;
    if (!venue || !text(venue.name)) return '';
    const site = webHref(venue.url);
    let html = '<div class="webcal-event-details__venue">';
    // A span, not <strong>: a theme's styling of <strong> should not restyle a name.
    html += `<span class="webcal-event-details__venue-name" style="font-weight:600">${escapeHtml(text(venue.name))}</span>`;
    if (site) {
        html += ` <a href="${escapeHtml(site)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(__('Venue website', 'agenticdaisy-calendar'))}">&#x2197;</a>`;
    }
    const address = venueAddressLine(venue);
    if (address) html += `<div class="webcal-event-details__venue-address">${escapeHtml(address)}</div>`;
    if (text(venue.phone)) html += `<div>${escapeHtml(text(venue.phone))}</div>`;
    if (!text(event.location)) {
        const map = venueMapLinkHtml(venue);
        if (map) html += `<div>${map}</div>`;
    }
    return `${html}</div>`;
};

const organizerHtml = (event) => {
    const organizer = event.organizer;
    if (!organizer || !text(organizer.name)) return '';
    /* translators: %s: organizer name. */
    let html = `<div class="webcal-event-details__organizer"><div>${escapeHtml(sprintf(__('Organized by %s', 'agenticdaisy-calendar'), text(organizer.name)))}</div>`;
    if (text(organizer.phone)) html += `<div>${escapeHtml(text(organizer.phone))}</div>`;
    if (text(organizer.email)) {
        const email = obscureEmail(text(organizer.email));
        html += `<div><a href="mailto:${email}">${email}</a></div>`;
    }
    const site = webHref(organizer.url);
    if (site) html += `<div>${outLink(site, escapeHtml(site))}</div>`;
    return `${html}</div>`;
};

const extraValueHtml = (row) => {
    const value = text(row.value);
    if (row.type === 'checkbox') return escapeHtml(__('Yes', 'agenticdaisy-calendar'));
    if (row.type === 'url' && webHref(value)) return outLink(value, escapeHtml(value));
    if (row.type === 'email') {
        const email = obscureEmail(value);
        return `<a href="mailto:${email}">${email}</a>`;
    }
    return escapeHtml(value);
};

const extraFieldsHtml = (event) => {
    const rows = (Array.isArray(event.extra_fields) ? event.extra_fields : [])
        .filter((row) => text(row?.label) && text(row?.value));
    if (rows.length === 0) return '';
    const items = rows.map((row) => `<dt style="font-weight:600">${escapeHtml(text(row.label))}</dt>`
        + `<dd style="margin:0 0 4px">${extraValueHtml(row)}</dd>`).join('');
    return `<dl class="webcal-event-details__extras" style="margin:0">${items}</dl>`;
};

const attachmentsHtml = (event) => {
    const files = (Array.isArray(event.attachments) ? event.attachments : []).filter((a) => webHref(a?.url));
    if (files.length === 0) return '';
    const links = files.map((a) => `<div><a href="${escapeHtml(webHref(a.url))}" target="_blank" rel="noopener noreferrer">${escapeHtml(text(a.filename) || text(a.url))}</a></div>`).join('');
    return `<div class="webcal-event-details__attachments"><span style="font-weight:600">${escapeHtml(__('Attachments', 'agenticdaisy-calendar'))}</span>${links}</div>`;
};

/**
 * The details as HTML, for Toast UI's popups and the List and Upcoming
 * Events views.
 *
 * @param {Object}  event                     Event from the REST API.
 * @param {Object}  [options]
 * @param {boolean} [options.attachments]     Include attachments, for a view
 *                                            that does not list them already.
 * @return {string} HTML, or '' when the event has none of them.
 */
export const eventDetailsHtml = (event, { attachments = false } = {}) => {
    if (!event) return '';
    const rows = [
        categoriesHtml(event),
        venueHtml(event),
        organizerHtml(event),
        extraFieldsHtml(event),
        attachments ? attachmentsHtml(event) : '',
    ].filter(Boolean);
    if (rows.length === 0) return '';
    return '<div class="webcal-event-details" style="font-size:12px;line-height:1.5">'
        + rows.map((row) => `<div style="margin:0 0 6px">${row}</div>`).join('')
        + '</div>';
};

/**
 * Whether the event has any of the details, so an otherwise empty row can
 * still open.
 *
 * @param {Object} event Event from the REST API.
 * @return {boolean}
 */
export const hasEventDetails = (event) => eventDetailsHtml(event) !== '';
