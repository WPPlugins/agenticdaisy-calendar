import { useState, useEffect } from '@wordpress/element';
import { TextControl, Button, TimePicker } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

/**
 * The event form's Start Time field.
 *
 * WordPress's TimePicker.TimeInput (hours, minutes, AM/PM) arrived in
 * WordPress 6.7. On 6.6, which the plugin still supports, it is undefined,
 * and rendering it crashed the whole event form: Add Event and Edit opened
 * nothing. There the form gets the same three fields, built here.
 *
 * @param {Object}   props
 * @param {string}   props.label    Field label.
 * @param {Object}   props.value    { hours: 0-23, minutes: 0-59 }.
 * @param {Function} props.onChange Called with { hours, minutes }.
 * @param {boolean}  props.is12Hour Hours 1-12 with AM/PM, else 0-23.
 * @param {Function} [props.native] WordPress's TimeInput; tests pass null.
 */
const StartTimeInput = ({ native = TimePicker?.TimeInput, ...props }) => {
    if (native) {
        const Native = native;
        return <Native {...props} />;
    }
    return <FallbackTimeInput {...props} />;
};

/** 0-23 hours as shown on a 12-hour clock. */
export function to12Hour(hours) {
    return { hours12: hours % 12 === 0 ? 12 : hours % 12, pm: hours >= 12 };
}

/** A 12-hour clock reading back to 0-23 hours. */
export function from12Hour(hours12, pm) {
    return (hours12 % 12) + (pm ? 12 : 0);
}

/** A typed number within [min, max], or null for anything else. */
export function parseField(text, min, max) {
    if (!/^\d{1,2}$/.test(String(text).trim())) {
        return null;
    }
    const n = Number(text);
    return n >= min && n <= max ? n : null;
}

const pad2 = (n) => String(n).padStart(2, '0');

const FallbackTimeInput = ({ label, value, onChange, is12Hour }) => {
    const { hours, minutes } = value;
    const { hours12, pm } = to12Hour(hours);
    const shownHours = is12Hour ? String(hours12) : pad2(hours);

    // What is typed, so a field can be empty for a moment while it is retyped.
    const [hoursText, setHoursText] = useState(shownHours);
    const [minutesText, setMinutesText] = useState(pad2(minutes));
    useEffect(() => setHoursText(shownHours), [shownHours]);
    useEffect(() => setMinutesText(pad2(minutes)), [minutes]);

    const setHours = (text) => {
        setHoursText(text);
        const n = is12Hour ? parseField(text, 1, 12) : parseField(text, 0, 23);
        if (n !== null) {
            onChange({ hours: is12Hour ? from12Hour(n, pm) : n, minutes });
        }
    };
    const setMinutes = (text) => {
        setMinutesText(text);
        const n = parseField(text, 0, 59);
        if (n !== null) {
            onChange({ hours, minutes: n });
        }
    };
    const setPm = (wantPm) => {
        if (wantPm !== pm) {
            onChange({ hours: from12Hour(hours12, wantPm), minutes });
        }
    };

    return (
        <fieldset className="webcal-time-input-fallback" style={{ border: 0, margin: 0, padding: 0 }}>
            <legend style={{ marginBottom: '8px', fontWeight: 600, fontSize: '11px', textTransform: 'uppercase' }}>
                {label}
            </legend>
            <div style={{ display: 'flex', gap: '4px', alignItems: 'flex-start' }}>
                <div style={{ width: '56px' }}>
                    <TextControl
                        label={__('Hours', 'agenticdaisy-calendar')}
                        type="number"
                        min={is12Hour ? 1 : 0}
                        max={is12Hour ? 12 : 23}
                        value={hoursText}
                        onChange={setHours}
                        onBlur={() => setHoursText(shownHours)}
                    />
                </div>
                <div style={{ width: '56px' }}>
                    <TextControl
                        label={__('Minutes', 'agenticdaisy-calendar')}
                        type="number"
                        min={0}
                        max={59}
                        value={minutesText}
                        onChange={setMinutes}
                        onBlur={() => setMinutesText(pad2(minutes))}
                    />
                </div>
                {is12Hour && (
                    <div role="group" aria-label={__('AM or PM', 'agenticdaisy-calendar')} style={{ display: 'flex', alignSelf: 'flex-end', marginBottom: '8px' }}>
                        <Button variant={pm ? 'secondary' : 'primary'} isPressed={!pm} onClick={() => setPm(false)}>
                            {__('AM', 'agenticdaisy-calendar')}
                        </Button>
                        <Button variant={pm ? 'primary' : 'secondary'} isPressed={pm} onClick={() => setPm(true)}>
                            {__('PM', 'agenticdaisy-calendar')}
                        </Button>
                    </div>
                )}
            </div>
        </fieldset>
    );
};

export default StartTimeInput;
