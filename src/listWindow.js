/**
 * Date windows for the calendar's list view.
 *
 * 'month' (the default) shows one calendar month, 1st to last day, as list
 * view always has. 'today' shows a rolling window that starts on the day it
 * is opened, so a page can list what is coming up rather than what already
 * happened this month (wordpress.org support: "list view starting with
 * current date").
 *
 * The rolling window is a fixed number of days rather than "one month"
 * because month arithmetic clamps: one month back from Mar 31 is Feb 28,
 * and paging forward again from there skips Mar 29–31. Fixed-length pages
 * always meet end to end.
 */

export const LIST_WINDOW_DAYS = 30;

const INITIAL_MONTH = /^(\d{4})-(\d{2})$/;

/** 'today' or 'month'; anything unrecognised is the month default. */
export const normalizeListStart = (value) => (value === 'today' ? 'today' : 'month');

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

const addDays = (d, days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);

/**
 * The date list view opens on.
 *
 * An initial month chosen by the page author wins in both modes; otherwise
 * month mode opens on the current month and today mode on today.
 */
export const listAnchor = (initialMonth, mode, now = new Date()) => {
    const match = INITIAL_MONTH.exec(initialMonth || '');
    if (match) {
        return new Date(Number(match[1]), Number(match[2]) - 1, 1);
    }
    return mode === 'today' ? startOfDay(now) : new Date(now.getFullYear(), now.getMonth(), 1);
};

/** First and last day (local, at midnight) of the page that contains anchor. */
export const listWindow = (anchor, mode) => {
    if (mode === 'today') {
        const start = startOfDay(anchor);
        return { start, last: addDays(start, LIST_WINDOW_DAYS - 1) };
    }
    return {
        start: new Date(anchor.getFullYear(), anchor.getMonth(), 1),
        last: new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0),
    };
};

/** The anchor of the next (dir = 1) or previous (dir = -1) page. */
export const stepListAnchor = (anchor, mode, dir) => (
    mode === 'today'
        ? addDays(startOfDay(anchor), dir * LIST_WINDOW_DAYS)
        : new Date(anchor.getFullYear(), anchor.getMonth() + dir, 1)
);

const localDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * start_date / end_date for the events request, as naive local datetimes.
 *
 * Not toISOString(): that converts local midnight to UTC, which east of UTC
 * is the previous calendar day, and the server filters by calendar date —
 * so the list picked up a day it was not showing. The month and week views
 * already send local bounds for the same reason.
 */
export const listRangeParams = (anchor, mode) => {
    const { start, last } = listWindow(anchor, mode);
    return { start: `${localDate(start)}T00:00:00`, end: `${localDate(last)}T23:59:59` };
};

/** The heading above the list: the month, or the range of days shown. */
export const listTitle = (anchor, mode, locale) => {
    if (mode !== 'today') {
        return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(anchor);
    }
    const { start, last } = listWindow(anchor, mode);
    const fmt = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' });
    return typeof fmt.formatRange === 'function'
        ? fmt.formatRange(start, last)
        : `${fmt.format(start)} – ${fmt.format(last)}`;
};
