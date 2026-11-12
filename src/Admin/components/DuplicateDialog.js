import {
    Button,
    CheckboxControl,
    Modal,
    TextControl,
} from '@wordpress/components';
import { useEffect, useState } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';
import { copyStarts, firstCopyDate, nextCopyDate } from '../../duplicateDates';

/**
 * "Duplicate": copy an event to one or more other dates in one step.
 *
 * Requested on the wordpress.org forums, for events that recur on no rule:
 * Duplicate used to put a single "(Copy)" on the same date, which then had
 * to be found, opened and moved. Each copy here keeps the original's time
 * of day (editable per copy), length, title and everything else; the server
 * copies the details and moves each copy to its date.
 */
const DuplicateDialog = ({ isOpen, event, busy = false, onRequestClose, onConfirm }) => {
    const [dates, setDates] = useState([]);
    const [openAfter, setOpenAfter] = useState(false);

    const allDay = Boolean(event?.allDay);

    // A fresh list each time it opens, for whichever event it opens on.
    useEffect(() => {
        if (isOpen && event) {
            setDates([firstCopyDate(event)]);
            setOpenAfter(false);
        }
    }, [isOpen, event?.id, event?.start]);

    if (!isOpen || !event) return null;

    const starts = copyStarts(dates, allDay);
    const setDate = (index, value) => setDates(dates.map((d, i) => (i === index ? value : d)));
    const removeDate = (index) => setDates(dates.filter((_, i) => i !== index));
    const addDate = () => setDates([...dates, nextCopyDate(dates, event)]);

    return (
        <Modal
            title={__('Duplicate Event', 'agenticdaisy-calendar')}
            className="webcal-duplicate-dialog"
            onRequestClose={onRequestClose}
        >
            <p>
                {sprintf(
                    /* translators: %s: event title */
                    __('Copy "%s" to these dates. Each copy keeps its details: time, location, categories and the rest.', 'agenticdaisy-calendar'),
                    event.title
                )}
            </p>
            {event.rrule && (
                <p className="webcal-duplicate-dialog__series">
                    {__('This is a repeating event: each copy is the whole series, starting on its date.', 'agenticdaisy-calendar')}
                </p>
            )}
            <ul className="webcal-duplicate-dialog__dates" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {dates.map((value, index) => (
                    // eslint-disable-next-line react/no-array-index-key -- rows have no identity but their place
                    <li key={index} style={{ display: 'flex', alignItems: 'flex-end', gap: '8px' }}>
                        <TextControl
                            label={sprintf(
                                /* translators: %d: copy number */
                                __('Copy %d', 'agenticdaisy-calendar'),
                                index + 1
                            )}
                            type={allDay ? 'date' : 'datetime-local'}
                            value={value}
                            onChange={(v) => setDate(index, v)}
                            __nextHasNoMarginBottom
                        />
                        {dates.length > 1 && (
                            <Button
                                isSecondary
                                isDestructive
                                label={sprintf(
                                    /* translators: %d: copy number */
                                    __('Remove copy %d', 'agenticdaisy-calendar'),
                                    index + 1
                                )}
                                icon="no-alt"
                                onClick={() => removeDate(index)}
                            />
                        )}
                    </li>
                ))}
            </ul>
            <Button variant="link" onClick={addDate} style={{ marginTop: '8px' }}>
                {__('+ Add another date', 'agenticdaisy-calendar')}
            </Button>
            {dates.length === 1 && (
                <div style={{ marginTop: '12px' }}>
                    <CheckboxControl
                        label={__('Open the copy in the editor afterward', 'agenticdaisy-calendar')}
                        checked={openAfter}
                        onChange={setOpenAfter}
                    />
                </div>
            )}
            <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <Button isSecondary onClick={onRequestClose}>
                    {__('Cancel', 'agenticdaisy-calendar')}
                </Button>
                <Button
                    isPrimary
                    disabled={busy || starts.length === 0}
                    onClick={() => onConfirm(starts, { openAfter: dates.length === 1 && openAfter })}
                >
                    {busy
                        ? __('Creating copies…', 'agenticdaisy-calendar')
                        : sprintf(
                            /* translators: %d: number of copies */
                            _n('Create %d copy', 'Create %d copies', starts.length, 'agenticdaisy-calendar'),
                            starts.length
                        )}
                </Button>
            </div>
        </Modal>
    );
};

export default DuplicateDialog;
