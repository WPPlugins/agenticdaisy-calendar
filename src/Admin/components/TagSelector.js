import { FormTokenField } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';

/**
 * Free-text tags for an event.
 *
 * Tags differ from categories on purpose: they are global, flat, colourless
 * labels, an event can carry many, and users type them rather than pick from
 * a managed list. FormTokenField is the WordPress control for exactly that —
 * it accepts new values while suggesting existing ones.
 *
 * The value is an array of names, not ids. The server matches-or-creates by
 * name (case-insensitively), so the editor never has to know whether a tag
 * already exists.
 */
const TagSelector = ({ value = [], onChange }) => {
    const [suggestions, setSuggestions] = useState([]);

    useEffect(() => {
        apiFetch({ path: '/webcal/v1/tags' })
            .then((data) => {
                if (Array.isArray(data)) {
                    setSuggestions(data.map((tag) => tag.name));
                }
            })
            .catch(() => {
                // Suggestions are a convenience; typing still works without
                // them, so a failed fetch must not block the editor.
                setSuggestions([]);
            });
    }, []);

    return (
        <div className="webcal-tag-selector" style={{ marginTop: '15px' }}>
            <FormTokenField
                label={__('Tags', 'agenticdaisy-calendar')}
                value={value}
                suggestions={suggestions}
                onChange={(tokens) => onChange(
                    // FormTokenField hands back strings, but a suggestion
                    // match can arrive as an object.
                    tokens
                        .map((t) => (typeof t === 'string' ? t : t?.value ?? ''))
                        .map((t) => t.trim())
                        .filter((t) => t !== ''),
                )}
                __experimentalExpandOnFocus
                __nextHasNoMarginBottom
            />
        </div>
    );
};

export default TagSelector;
