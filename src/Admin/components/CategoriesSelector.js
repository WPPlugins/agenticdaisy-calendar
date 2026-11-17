import { BaseControl, CheckboxControl, Button } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';

/**
 * Choose any number of categories for an event.
 *
 * An event in several categories shows on every calendar limited to any of
 * them (wordpress.org support: offering one event on several calendars
 * without duplicating it). The value is the list of IDs, primary first; the
 * primary category sets the event's color, so the control says which one
 * that is and lets another be moved to the front.
 *
 * @param {Object}   props
 * @param {number[]} props.value    Chosen category IDs, primary first.
 * @param {Function} props.onChange Receives the new list.
 */
const CategoriesSelector = ({ value, onChange }) => {
    const [categories, setCategories] = useState([]);
    const chosen = Array.isArray(value) ? value : [];

    useEffect(() => {
        apiFetch({ path: '/webcal/v1/categories' })
            .then((data) => setCategories(Array.isArray(data) ? data : []))
            .catch(() => setCategories([]));
    }, []);

    const toggle = (id) => onChange(
        chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]
    );
    const makePrimary = (id) => onChange([id, ...chosen.filter((x) => x !== id)]);
    const nameOf = (id) => categories.find((c) => c.id === id)?.name || String(id);

    return (
        <div className="webcal-categories-selector" style={{ marginTop: '15px' }}>
            <BaseControl
                label={__('Categories', 'agenticdaisy-calendar')}
                help={__('The event appears on every calendar showing any of these categories.', 'agenticdaisy-calendar')}
                __nextHasNoMarginBottom
            >
                {categories.map((c) => {
                    const isChosen = chosen.includes(c.id);
                    return (
                        <div key={c.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                            <CheckboxControl
                                label={c.name}
                                help={c.description || undefined}
                                checked={isChosen}
                                onChange={() => toggle(c.id)}
                                __nextHasNoMarginBottom
                            />
                            {isChosen && chosen[0] !== c.id && (
                                <Button
                                    variant="link"
                                    onClick={() => makePrimary(c.id)}
                                    aria-label={sprintf(
                                        /* translators: %s: category name. */
                                        __('Use %s for the color', 'agenticdaisy-calendar'),
                                        c.name
                                    )}
                                >
                                    {__('Use for color', 'agenticdaisy-calendar')}
                                </Button>
                            )}
                        </div>
                    );
                })}
            </BaseControl>
            {chosen.length > 1 && (
                <p className="description" style={{ marginTop: '4px' }}>
                    {sprintf(
                        /* translators: %s: category name. */
                        __('%s sets the color on the calendar.', 'agenticdaisy-calendar'),
                        nameOf(chosen[0])
                    )}
                </p>
            )}
        </div>
    );
};

export default CategoriesSelector;
