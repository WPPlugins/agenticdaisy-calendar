/**
 * Where a calendar shows holidays (wordpress.org support: "can we opt to hide
 * Holidays from the list view?"). Global holidays are merged into every
 * calendar; the Show Holidays setting (block) / show_holidays (shortcode)
 * keeps them everywhere (default), in month, week and day views only, or
 * nowhere.
 */

/** The login holidays belong to; also the Holidays entry in the Layers filter. */
export const HOLIDAY_LAYER = '__holidays__';

/**
 * @param {unknown} value The setting as stored or typed.
 * @return {'true'|'calendar'|'false'}
 */
export const normalizeShowHolidays = (value) => {
    if (value === false || value === 'false' || value === 'no') return 'false';
    if (value === 'calendar') return 'calendar';
    return 'true';
};

/**
 * @param {'true'|'calendar'|'false'} mode
 * @param {string} view month, week, day or list.
 * @return {boolean}
 */
export const holidaysShownIn = (mode, view) => mode === 'true' || (mode === 'calendar' && view !== 'list');
