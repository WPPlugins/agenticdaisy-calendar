import { dateI18n } from '@wordpress/date';

/**
 * The date line of the Quick View popup, in the site's Date Format and Time
 * Format settings.
 *
 * Toast UI's built-in popupDetailDate template hard-codes "YYYY.MM.DD hh:mm
 * tt", so without this override the popup ignored both settings. The layout
 * matches Toast UI's own: the end date is only repeated when it differs from
 * the start date.
 *
 * @param {Object}  event            Toast UI's popupDetailDate argument.
 * @param {boolean} event.isAllday   Whether the event is all-day.
 * @param {Object}  event.start      TZDate or Date.
 * @param {Object}  event.end        TZDate or Date.
 * @param {Object}  settings         webcalApiSettings (dateFormat, timeFormat).
 * @return {string} HTML-safe text.
 */
export const formatPopupDetailDate = ({ isAllday, start, end }, settings = window.webcalApiSettings || {}) => {
    const dateFormat = settings.dateFormat || 'Y-m-d';
    const timeFormat = settings.timeFormat === '24' ? 'H:i' : 'g:i A';
    const s = toDate(start);
    const e = toDate(end);
    const sameDay = s.toDateString() === e.toDateString();

    let text;
    if (isAllday) {
        text = fmt(dateFormat, s) + (sameDay ? '' : ` – ${fmt(dateFormat, e)}`);
    } else {
        const endFormat = sameDay ? timeFormat : `${dateFormat} ${timeFormat}`;
        text = `${fmt(`${dateFormat} ${timeFormat}`, s)} – ${fmt(endFormat, e)}`;
    }
    return escapeHtml(text);
};

const toDate = (value) => (value instanceof Date ? value : value.toDate());

// The calendar grid shows times in the browser's zone, so the popup must too.
// dateI18n() would otherwise use the WordPress site zone, and a visitor in
// another zone would see a popup that disagrees with the event it came from.
const fmt = (format, date) => dateI18n(format, date, -date.getTimezoneOffset());

const escapeHtml = (text) => text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
