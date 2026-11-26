/**
 * An event's Online Meeting URL, wherever the event is shown.
 *
 * The event's own page has always offered "Join online"; the popups, List
 * view and Upcoming Events left the link out (wordpress.org support: "I put
 * a YouTube link in the URL field but it doesn't appear in the popup"). They
 * use these, worded as the event page words it. Shared by the public
 * calendar and the admin calendar.
 */
import { __, sprintf } from '@wordpress/i18n';

const escapeHtml = (text) => String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * "Join online", or "Join online (Zoom)" with a provider.
 *
 * @param {?string} label The event's Meeting Provider.
 * @return {string} Link text.
 */
export const joinOnlineText = (label) => (label
    /* translators: %s: meeting provider name, e.g. Zoom. */
    ? sprintf(__('Join online (%s)', 'agenticdaisy-calendar'), label)
    : __('Join online', 'agenticdaisy-calendar'));

/**
 * The event's meeting link, if it is a web link.
 *
 * The REST API only stores http(s) URLs; this checks again, as the link is
 * written into HTML here.
 *
 * @param {{ conference_url?: ?string }} event Event from the REST API.
 * @return {string} The URL, or ''.
 */
export const conferenceHref = (event) => {
    const url = typeof event?.conference_url === 'string' ? event.conference_url.trim() : '';
    return /^https?:\/\//i.test(url) ? url : '';
};

/**
 * The "Join online" link as HTML, for Toast UI's popups.
 *
 * @param {{ conference_url?: ?string, conference_label?: ?string }} event Event from the REST API.
 * @return {string} HTML, or '' without a link.
 */
export const conferenceLinkHtml = (event) => {
    const href = conferenceHref(event);
    if (!href) {
        return '';
    }
    return '<div class="webcal-conference-link">'
        + `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">`
        + `${escapeHtml(joinOnlineText(event.conference_label))} &#x2197;</a></div>`;
};

/**
 * Location for the "Add to Google / Outlook / Yahoo" links: the meeting
 * link for an online-only event, so it reaches the attendee's calendar.
 *
 * @param {{ location?: ?string, conference_url?: ?string }} event Event from the REST API.
 * @return {string} Location.
 */
export const addToCalendarLocation = (event) => event?.location || conferenceHref(event);
