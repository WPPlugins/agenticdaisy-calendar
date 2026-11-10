/**
 * The calendar's continuous list view, and the list height setting.
 *
 * wordpress.org support, "Continuous feed with scroll bar and height limit":
 * a list that keeps loading upcoming events as the visitor scrolls, inside
 * a box of fixed height. The feed loads one 30-day window at a time (see
 * listWindow.js), so no request asks the server for a year at once, and it
 * stops a year ahead.
 */

export const FEED_HORIZON_DAYS = 365;

// A positive number (at most 4 digits, 2 decimals) and one unit. Anything
// else is dropped: the value becomes inline CSS, so it must not be able to
// carry a second declaration.
const LIST_HEIGHT = /^(\d{1,4}(?:\.\d{1,2})?)(px|em|rem|vh)$/;

/** The height as written ("500px"), lower-cased, or '' when not a valid one. */
export const normalizeListHeight = (value) => {
    const text = String(value ?? '').trim().toLowerCase();
    const match = LIST_HEIGHT.exec(text);
    return match && Number(match[1]) > 0 ? text : '';
};

/** 'continuous' or 'pages'; anything unrecognized is the paged default. */
export const normalizeListMode = (value) => (value === 'continuous' ? 'continuous' : 'pages');

const occurrenceKey = (event) => `${event.id}-${event.start}`;

/**
 * The feed after loading another window: what is shown, then what is new.
 *
 * An event that spans a window edge is returned by both requests, so an
 * occurrence already shown is not added twice.
 */
export const mergeFeedEvents = (shown, more) => {
    const seen = new Set(shown.map(occurrenceKey));
    const added = [];
    more.forEach((event) => {
        const key = occurrenceKey(event);
        if (!seen.has(key)) {
            seen.add(key);
            added.push(event);
        }
    });
    return [...shown, ...added];
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whether the window starting at nextAnchor is still inside the horizon. */
export const feedHasMore = (start, nextAnchor) => {
    // Rounded: across a DST change two local midnights are 23 or 25 hours apart.
    const days = Math.round((nextAnchor - start) / DAY_MS);
    return days < FEED_HORIZON_DAYS;
};
