/**
 * Which event a Toast UI detail popup is showing.
 *
 * Toast UI's event id is "<event id>:<start>" (see mapEventForCalendar in
 * frontend.js), one per occurrence. The lookup used to compare it with the
 * bare event id, which never matched, so every popup fell back to its title
 * and an occurrence of a repeating event got the first occurrence's links:
 * "View Event Details" and "Edit" both pointed at the series' first date.
 *
 * @param {Object[]}    events  The events as the REST API returned them.
 * @param {string|null} toastId The id from Toast UI's clickEvent, if any.
 * @param {string}      title   The title the popup shows, as a fallback.
 * @return {Object|null}
 */
export const findPopupEvent = (events, toastId, title) => {
    if (toastId != null) {
        const exact = events.find((e) => `${e.id}:${e.start}` === String(toastId));
        if (exact) return exact;
    }
    if (!title) return null;
    const exact = events.find((e) => e.title === title);
    if (exact) return exact;
    // A partial match (the popup can drop an emoji) only when it is the only
    // one: a guess could hand the popup another event's links, Edit included.
    const partial = events.filter((e) => e.title?.includes(title));
    return partial.length === 1 ? partial[0] : null;
};
