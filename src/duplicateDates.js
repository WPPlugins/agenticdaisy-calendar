/**
 * Dates for "Duplicate": the copies an editor asks for, as the date and time
 * inputs hold them and as POST /events/{id}/duplicate takes them.
 *
 * Form values are local wall-clock times: YYYY-MM-DD for an all-day event,
 * YYYY-MM-DDTHH:MM (a datetime-local input) otherwise.
 */

const pad = (n) => String(n).padStart(2, '0');

const parse = (value) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value || '');
    if (!m) return null;
    const [y, mo, d, h = '0', mi = '0', s = '0'] = m.slice(1);
    if (Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) return null;
    const date = new Date(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s));
    if (date.getMonth() !== Number(mo) - 1 || date.getDate() !== Number(d)) return null;
    return date;
};

const toFormValue = (date, allDay) => {
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    return allDay ? day : `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const dayAfter = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1, date.getHours(), date.getMinutes());

/**
 * The first date offered: the day after the original, at its time.
 *
 * @param {{start: string, allDay: boolean}} event
 * @return {string} A form value.
 */
export const firstCopyDate = (event) => {
    const start = parse(event.start) || new Date();
    return toFormValue(dayAfter(start), Boolean(event.allDay));
};

/**
 * The date "+ Add another date" offers: the day after the last one listed.
 *
 * @param {string[]} values The dates listed so far.
 * @param {{start: string, allDay: boolean}} event
 * @return {string} A form value.
 */
export const nextCopyDate = (values, event) => {
    const last = [...values].reverse().map(parse).find(Boolean);
    return last ? toFormValue(dayAfter(last), Boolean(event.allDay)) : firstCopyDate(event);
};

/**
 * A form value as the API's `start`, or null when it is not a real date.
 *
 * @param {string}  value
 * @param {boolean} allDay
 * @return {string|null}
 */
export const toStartParam = (value, allDay) => {
    const date = parse(value);
    if (!date) return null;
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    return allDay ? day : `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

/**
 * The starts to create copies at: valid ones only, each once, in order.
 *
 * @param {string[]} values
 * @param {boolean}  allDay
 * @return {string[]}
 */
export const copyStarts = (values, allDay) => [...new Set(values.map((v) => toStartParam(v, allDay)).filter(Boolean))];
