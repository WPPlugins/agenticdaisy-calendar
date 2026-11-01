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

/** Whether an event belongs to one of the chosen categories (none chosen: all do). */
export const inCategories = (ids, event) => ids.length === 0 || ids.includes(event.category_id);
