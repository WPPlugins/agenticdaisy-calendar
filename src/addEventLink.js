/**
 * The frontend "+ Add Event" button hands off to the admin calendar's event
 * form. It used to link to the admin calendar and stop there, so an editor had
 * to find "+ Add Event" a second time and then navigate back to the page they
 * started on. The link now asks the admin calendar to open the form at once,
 * on the day being viewed, and to send the editor back when they are done.
 *
 * The frontend "Edit" link does the same for an existing event: the admin
 * calendar opens that event's form, and the editor comes back afterward,
 * instead of hunting for the event in the dashboard calendar. "Duplicate"
 * opens the dialog that copies it to other dates, the same way.
 */

// Prefixed: admin.php already gives a plain `action` parameter a meaning.
export const ADD_EVENT_PARAMS = ['webcal_new', 'webcal_date', 'webcal_return'];
export const EDIT_EVENT_PARAMS = ['webcal_edit', 'webcal_duplicate', 'webcal_occurrence', 'webcal_return'];

const pad = (n) => String(n).padStart(2, '0');

/**
 * @param {string} adminUrl   The admin calendar URL (webcalApiSettings.adminEventsUrl).
 * @param {Object} options
 * @param {Date}   [options.date]      Day to preset in the form, local time.
 * @param {string} [options.returnUrl] Where to send the editor afterward.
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
 * only an address on this site's own origin is honored, or the link would be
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

/**
 * @param {string} adminUrl The admin calendar URL (webcalApiSettings.adminEventsUrl).
 * @param {Object} options
 * @param {number|string} options.id          The event to edit.
 * @param {string}        [options.occurrence] Start of the occurrence clicked, for a repeating event.
 * @param {string}        [options.returnUrl]  Where to send the editor afterward.
 * @param {boolean}       [options.duplicate]  Open "Duplicate" for the event instead of its form.
 * @return {string} The deep link.
 */
export const buildEditEventUrl = (adminUrl, { id, occurrence, returnUrl, duplicate = false } = {}) => {
    const url = new URL(adminUrl, window.location.href);
    url.searchParams.set(duplicate ? 'webcal_duplicate' : 'webcal_edit', String(id));
    if (occurrence) {
        url.searchParams.set('webcal_occurrence', occurrence);
    }
    if (returnUrl) {
        url.searchParams.set('webcal_return', returnUrl);
    }
    return url.toString();
};

/**
 * Read an edit link on the admin calendar. Whether the editor may edit the
 * event is not decided here: the form loads it, and saves it, through the
 * REST API, which checks.
 *
 * @param {string} search Query string, e.g. window.location.search.
 * @param {string} origin This site's origin, e.g. window.location.origin.
 * @return {{id: number|null, occurrence: string|null, returnUrl: string|null, duplicate: boolean}}
 */
export const readEditEventRequest = (search, origin) => {
    const params = new URLSearchParams(search);
    const duplicate = params.has('webcal_duplicate') && !params.has('webcal_edit');
    const raw = params.get(duplicate ? 'webcal_duplicate' : 'webcal_edit') || '';
    if (!/^[1-9]\d*$/.test(raw)) {
        return { id: null, occurrence: null, returnUrl: null, duplicate: false };
    }
    const occurrence = params.get('webcal_occurrence') || '';
    return {
        id: Number(raw),
        occurrence: /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$/.test(occurrence) ? occurrence : null,
        returnUrl: sameOrigin(params.get('webcal_return'), origin),
        duplicate,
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

const parseLocal = (value) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2}))?$/.exec(value || '');
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4] || 0), Number(m[5] || 0), Number(m[6] || 0));
};

const formatLocal = (date, dateOnly) => {
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    return dateOnly ? day : `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

/**
 * A repeating event as the occurrence an edit link named, shaped like the
 * occurrence the admin calendar would have clicked: its start moved there and
 * its end by the same length. The REST API hands back the series as stored,
 * starting on its first date.
 *
 * @param {Object} event      The event from GET /webcal/v1/events/{id}.
 * @param {string} occurrence YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS, local time.
 * @return {Object} A new event object.
 */
export const atOccurrence = (event, occurrence) => {
    const seriesStart = parseLocal(event.start);
    const seriesEnd = parseLocal(event.end) || seriesStart;
    const at = parseLocal(occurrence);
    if (!seriesStart || !at) return { ...event };

    const dateOnly = Boolean(event.allDay);
    // A date alone for a timed series: that day, at the series' time.
    if (!dateOnly && !occurrence.includes('T')) {
        at.setHours(seriesStart.getHours(), seriesStart.getMinutes(), seriesStart.getSeconds());
    }
    const end = new Date(at.getTime() + (seriesEnd.getTime() - seriesStart.getTime()));
    return {
        ...event,
        start: formatLocal(at, dateOnly),
        end: formatLocal(end, dateOnly),
        isOccurrence: true,
    };
};
