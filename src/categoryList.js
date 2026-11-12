/**
 * The `category` attribute of the calendar and Upcoming Events blocks.
 *
 * A comma-separated list of category ids, empty meaning every category.
 * Blocks saved before multi-select hold a single id, which is a one-item
 * list, so they need no migration.
 */

/** Positive integer ids from the attribute, deduped, in order. */
export const parseCategoryIds = (value) => {
    const ids = [];
    String(value ?? '').split(',').forEach((part) => {
        const trimmed = part.trim();
        if (!/^\d+$/.test(trimmed)) return;
        const id = Number(trimmed);
        if (id > 0 && !ids.includes(id)) ids.push(id);
    });
    return ids;
};

export const formatCategoryIds = (ids) => ids.join(',');

/** The attribute value with id added if absent, removed if present. */
export const toggleCategoryId = (value, id) => {
    const ids = parseCategoryIds(value);
    return formatCategoryIds(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
};

/**
 * The categories an event is in, primary first.
 *
 * Events can be in several categories (`category_ids`); data from before
 * that, or from a caller that only sends the primary, has `category_id`.
 */
export const eventCategoryIds = (event) => {
    if (Array.isArray(event.category_ids) && event.category_ids.length > 0) {
        return event.category_ids;
    }
    return event.category_id === null || event.category_id === undefined ? [] : [event.category_id];
};

/** Whether an event is in any of the chosen categories (none chosen: all are). */
export const inCategories = (ids, event) => ids.length === 0
    || eventCategoryIds(event).some((id) => ids.includes(id));

/**
 * Whether the category legend hides an event: only when every one of its
 * categories is hidden, so an event in two categories stays while either is
 * shown. An uncategorized event follows the legend's Uncategorized entry,
 * whose key is null.
 */
export const hiddenByLegend = (event, hidden) => {
    const ids = eventCategoryIds(event);
    return ids.length === 0 ? hidden.has(null) : ids.every((id) => hidden.has(id));
};

/**
 * Which entries the printed color key shows: the categories (null for
 * uncategorized) and calendars the events in view use. The key used to list
 * every category on the site; with dozens of them it pushed the calendar
 * onto a second sheet and left the first holding a list of names.
 *
 * @param {Object[]} events The events in view.
 * @return {{category: (id: number|null) => boolean, layer: (login: string) => boolean}}
 */
export const printKeyFilter = (events) => {
    const categories = new Set();
    const creators = new Set();
    for (const event of events) {
        const ids = eventCategoryIds(event);
        if (ids.length === 0) categories.add(null);
        ids.forEach((id) => categories.add(id));
        if (event.createdBy) creators.add(event.createdBy);
    }
    return {
        category: (id) => categories.has(id),
        layer: (login) => creators.has(login),
    };
};

