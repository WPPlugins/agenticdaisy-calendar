/**
 * The frontend "+ Add Event" button hands off to the admin calendar's event
 * form. It used to link to the admin calendar and stop there, so an editor had
 * to find "+ Add Event" a second time and then navigate back to the page they
 * started on. The link now asks the admin calendar to open the form at once,
 * on the day being viewed, and to send the editor back when they are done.
 */

// Prefixed: admin.php already gives a plain `action` parameter a meaning.
export const ADD_EVENT_PARAMS = ['webcal_new', 'webcal_date', 'webcal_return'];

const pad = (n) => String(n).padStart(2, '0');

/**
 * @param {string} adminUrl   The admin calendar URL (webcalApiSettings.adminEventsUrl).
 * @param {Object} options
 * @param {Date}   [options.date]      Day to preset in the form, local time.
 * @param {string} [options.returnUrl] Where to send the editor afterwards.
 * @return {string} The deep link.
 */
export const buildAddEventUrl = (adminUrl, { date, returnUrl } = {}) => {
    const url = new URL(adminUrl, window.location.href);
    url.searchParams.set('webcal_new', '1');
    if (date instanceof Date && !Number.isNaN(date.getTime())) {
        url.searchParams.set('webcal_date', `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`);
    }
    if (returnUrl) {
        url.searchParams.set('webcal_return', returnUrl);
    }
    return url.toString();
};

/**
 * Read a deep link on the admin calendar.
 *
 * The return address comes from the query string, so anyone can craft one:
 * only an address on this site's own origin is honoured, or the link would be
 * an open redirect behind a trusted admin URL.
 *
 * @param {string} search Query string, e.g. window.location.search.
 * @param {string} origin This site's origin, e.g. window.location.origin.
 * @return {{open: boolean, start: string|null, returnUrl: string|null}}
 */
export const readAddEventRequest = (search, origin) => {
    const params = new URLSearchParams(search);
    if (params.get('webcal_new') !== '1') {
        return { open: false, start: null, returnUrl: null };
    }
    return {
        open: true,
        start: parseDay(params.get('webcal_date')),
        returnUrl: sameOrigin(params.get('webcal_return'), origin),
    };
};

// 09:00 on the day, matching what a click on a day cell presets.
const parseDay = (value) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
    return `${m[1]}-${m[2]}-${m[3]}T09:00:00`;
};

const sameOrigin = (value, origin) => {
    if (!value) return null;
    try {
        const url = new URL(value, origin);
        return url.origin === origin ? url.toString() : null;
    } catch {
        return null;
    }
};
