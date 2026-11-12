/**
 * Month view's "more" link, below the day's events.
 *
 * When a day has more events than fit, Toast UI shows "N more" in the cell's
 * header, beside the date, where people do not look for it (wordpress.org
 * support: "I would expect it to be below the 3 items listed"). Toast UI's
 * month cells can also have a footer, which gets the same hidden-event count;
 * giving the footer a height makes Toast leave room for it when deciding how
 * many events fit, so the link sits below the last one without covering it.
 * Shared by the public calendar and the admin calendar.
 */
import { _n, sprintf } from '@wordpress/i18n';

/** Footer height in px: one line of the link. */
const FOOTER_HEIGHT = 18;

/**
 * Month view's height, given the height the calendar has in other views.
 *
 * The footer's room comes out of the events: Toast fits them (26px each)
 * into the row less a 30px header and the footer. At the public calendar's
 * 600px, a six-week month's rows are ~94px, and an 18px footer left room
 * for one event where there had been two (1.5.2's first gate caught a day
 * with two events showing one and "+1 more"). Month view grows by one
 * footer per week row, so every cell keeps the room it had without one.
 *
 * @param {number} base Height in px in the other views.
 * @param {string} view The current view.
 * @return {number} Height in px.
 */
export const calendarHeight = (base, view) => (view === 'month' ? base + 6 * FOOTER_HEIGHT : base);

/** "+2 more", translated, singular and plural. */
export const moreLabel = (count) => sprintf(
    /* translators: %d: number of events on the day that are not shown. */
    _n('+%d more', '+%d more', count, 'agenticdaisy-calendar'),
    count
);

const escapeHtml = (text) => String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Toast UI theme: a footer on every month cell. */
export const MONTH_MORE_THEME = {
    month: { gridCell: { footerHeight: FOOTER_HEIGHT } },
};

/** Toast UI templates: the link in the footer, nothing in the header. */
export const MONTH_MORE_TEMPLATES = {
    // Toast still renders an (empty) button in the header; frontend.css and
    // admin-calendar.css hide it.
    monthGridHeaderExceed: () => '',
    monthGridFooterExceed: (hiddenEvents) => `<span class="webcal-month-more">${escapeHtml(moreLabel(hiddenEvents))}</span>`,
    monthGridFooter: () => '',
};
