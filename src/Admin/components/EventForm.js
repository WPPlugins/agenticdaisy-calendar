import { useState, useEffect, useRef } from '@wordpress/element';
import {
    TextControl,
    SelectControl,
    ToggleControl,
    Button,
    Modal,
    PanelBody,
    DatePicker,
    Notice
} from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import RRuleBuilder from './RRuleBuilder';
import ParticipantSelector from './ParticipantSelector';
import AttachmentSelector from './AttachmentSelector';
import CategoriesSelector from './CategoriesSelector';
import PlaceSelector from './PlaceSelector';
import apiFetch from '@wordpress/api-fetch';
import TagSelector from './TagSelector';
import DescriptionEditor from './DescriptionEditor';
import RsvpPanel from './RsvpPanel';
import StartTimeInput from './StartTimeInput';

/**
 * Format a Date as a local ISO string (YYYY-MM-DDTHH:MM:SS) without timezone suffix.
 */
export function toLocalISO(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * Get the current time rounded up to the next 15-minute interval,
 * formatted as a local ISO string for DateTimePicker.
 */
export function roundedLocalNow() {
    const now = new Date();
    const remainder = now.getMinutes() % 15;
    if (remainder > 0) {
        now.setMinutes(now.getMinutes() + (15 - remainder));
    }
    now.setSeconds(0, 0);
    return toLocalISO(now);
}

const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Whether the form edits an existing event. Add Event opens it with a
 * pre-filled start but no id; editing one occurrence of a repeating event
 * also has no id yet, but it is still an edit of that event.
 *
 * @param {?{id?: number, isInstanceEdit?: boolean}} event
 * @returns {boolean}
 */
export function isEditing(event) {
    return Boolean(event && (event.id > 0 || event.isInstanceEdit));
}

/**
 * The start as its date and time parts, whatever shape it arrives in: the
 * REST API's "2026-04-05T19:00:00" (or "2026-04-05" for an all-day event),
 * a date picker's string, or a Date.
 *
 * @param {string|Date} start
 * @return {{ date: string, hours: number, minutes: number }}
 */
export function splitStart(start) {
    const text = start instanceof Date ? toLocalISO(start) : String(start || '');
    const m = text.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}):(\d{2}))?/);
    if (!m) {
        return splitStart(roundedLocalNow());
    }
    return { date: m[1], hours: m[2] ? Number(m[2]) : 9, minutes: m[3] ? Number(m[3]) : 0 };
}

/** The start on another day, at the same time. */
export function withStartDate(start, picked) {
    const { hours, minutes } = splitStart(start);
    return `${splitStart(picked).date}T${pad2(hours)}:${pad2(minutes)}:00`;
}

/** The start at another time, on the same day. */
export function withStartTime(start, { hours, minutes }) {
    return `${splitStart(start).date}T${pad2(hours)}:${pad2(minutes)}:00`;
}

const EventForm = ({ event, isOpen, onRequestClose, onSave, onDelete, onDeleteOccurrence, onDuplicate, saveError }) => {
    const editorRef = useRef(null);
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [start, setStart] = useState(roundedLocalNow());
    const [allDay, setAllDay] = useState(false);
    const [duration, setDuration] = useState(60);
    const [location, setLocation] = useState('');
    const [rrule, setRrule] = useState('');
    const [participants, setParticipants] = useState([]);
    const [attachments, setAttachments] = useState([]);
    const [access, setAccess] = useState(window.webcalApiSettings?.defaultAccess || 'P');
    // Primary first: the first category sets the event's color.
    const [categoryIds, setCategoryIds] = useState([]);
    const [tags, setTags] = useState([]);
    const [conferenceUrl, setConferenceUrl] = useState('');
    const [conferenceLabel, setConferenceLabel] = useState('');
    const [featuredImageId, setFeaturedImageId] = useState(0);
    const [featuredImageUrl, setFeaturedImageUrl] = useState('');
    const [venueId, setVenueId] = useState(0);
    // Custom fields: the definitions come from the site, the values from the
    // event. Kept apart because a value for a field nobody has defined has
    // nowhere to render, and a defined field with no value still needs a box.
    const [extraFields, setExtraFields] = useState([]);
    const [extras, setExtras] = useState({});
    const [organizerId, setOrganizerId] = useState(0);
    const [errors, setErrors] = useState({});

    const currentUser = window.webcalApiSettings?.currentUser || '';

    useEffect(() => {
        apiFetch({ path: '/webcal/v1/extra-fields' })
            .then((data) => setExtraFields(data.fields || []))
            .catch(() => setExtraFields([]));
    }, []);

    useEffect(() => {
        if (event) {
            setTitle(event.title || '');
            const desc = event.description || '';
            setDescription(desc);
            editorRef.current?.setContent(desc);
            setStart(event.start || roundedLocalNow());
            setAllDay(event.allDay || false);
            setDuration(event.allDay ? 1440 : (event.duration || 60));
            setLocation(event.location || '');
            setRrule(event.rrule || '');
            setParticipants(event.participants || (currentUser ? [currentUser] : []));
            setAttachments(event.attachments || []);
            setAccess(event.access || 'P');
            setCategoryIds(
                Array.isArray(event.category_ids) && event.category_ids.length > 0
                    ? event.category_ids
                    : (event.category_id ? [event.category_id] : [])
            );
            setTags(event.tags || []);
            setConferenceUrl(event.conference_url || '');
            setConferenceLabel(event.conference_label || '');
            setFeaturedImageId(event.featured_image_id || 0);
            setFeaturedImageUrl(event.featured_image_url || '');
            // The payload carries the whole record; the form only needs the id.
            setVenueId(event.venue?.id || 0);
            setOrganizerId(event.organizer?.id || 0);
            setExtras(event.extras || {});
            setErrors({});
        } else {
            setTitle('');
            setDescription('');
            editorRef.current?.setContent('');
            setStart(roundedLocalNow());
            setAllDay(false);
            setDuration(60);
            setLocation('');
            setRrule('');
            setParticipants(currentUser ? [currentUser] : []);
            setAttachments([]);
            setAccess(window.webcalApiSettings?.defaultAccess || 'P');
            setCategoryIds([]);
            setTags([]);
            setConferenceUrl('');
            setConferenceLabel('');
            setFeaturedImageId(0);
            setFeaturedImageUrl('');
            // Without these, opening "new event" straight after editing one
            // carries that event's venue and organizer into the new form.
            setVenueId(0);
            setOrganizerId(0);
            setExtras({});
            setErrors({});
        }
    }, [event]);

    const validate = () => {
        const newErrors = {};
        if (!title.trim()) {
            newErrors.title = __('Title is required', 'agenticdaisy-calendar');
        }
        if (!allDay && duration <= 0) {
            newErrors.duration = __('Duration must be positive', 'agenticdaisy-calendar');
        }
        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const buildEventData = (extra = {}) => ({
        id: event ? event.id : 0,
        title,
        description,
        start,
        allDay,
        duration: allDay ? 1440 : duration,
        location,
        access,
        rrule,
        participants,
        attachments,
        category_ids: categoryIds,
        tags,
        conference_url: conferenceUrl,
        conference_label: conferenceLabel,
        featured_image_id: featuredImageId || 0,
        venue_id: venueId || 0,
        organizer_id: organizerId || 0,
        extras,
        // An "only this occurrence" edit saves as a new event and needs the
        // series and date it replaces, or the original occurrence stays on
        // the calendar beside the edited copy.
        ...(event && event.isInstanceEdit ? {
            isInstanceEdit: true,
            originalEventId: event.originalEventId,
            instanceDate: event.instanceDate,
        } : {}),
        ...extra,
    });

    const handleSave = () => {
        if (!validate()) return;
        onSave(buildEventData());
    };

    const handleForceSave = () => {
        onSave(buildEventData({ force: true }));
    };

    // Scroll modal to top when a save error appears so the user sees it
    const modalRef = useRef(null);
    useEffect(() => {
        if (saveError && modalRef.current) {
            modalRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }, [saveError]);

    if (!isOpen) return null;

    return (
        <Modal
            title={isEditing(event) ? __('Edit Event', 'agenticdaisy-calendar') : __('Create Event', 'agenticdaisy-calendar')}
            onRequestClose={onRequestClose}
            style={{ width: '580px', maxWidth: '90vw' }}
        >
            <PanelBody>
                <div ref={modalRef} />
                {saveError && saveError.type === 'conflict' && (
                    <Notice status="warning" isDismissible={false} className="webcal-conflict-notice">
                        <p><strong>{saveError.message}</strong></p>
                        {saveError.conflicts && saveError.conflicts.length > 0 && (
                            <ul style={{ margin: '8px 0', paddingLeft: '20px' }}>
                                {saveError.conflicts.map((c) => (
                                    <li key={c.id}>{c.title} — {new Date(c.start).toLocaleString()}</li>
                                ))}
                            </ul>
                        )}
                        <Button isSecondary onClick={handleForceSave} style={{ marginTop: '4px' }}>
                            {__('Save Anyway', 'agenticdaisy-calendar')}
                        </Button>
                    </Notice>
                )}
                {saveError && saveError.type === 'error' && (
                    <Notice status="error" isDismissible={false}>
                        {saveError.message}
                    </Notice>
                )}
                <TextControl
                    label={__('Event Title', 'agenticdaisy-calendar')}
                    value={title}
                    onChange={setTitle}
                    help={errors.title}
                />
                <DescriptionEditor
                    initialContent={description}
                    onChange={setDescription}
                    ref={editorRef}
                />
                <div style={{ marginBottom: '16px' }}>
                    <label style={{ display: 'block', marginBottom: '8px', fontWeight: 600, fontSize: '11px', textTransform: 'uppercase' }}>
                        {__('Featured Image', 'agenticdaisy-calendar')}
                    </label>
                    {featuredImageUrl ? (
                        <div>
                            <img
                                src={featuredImageUrl}
                                alt={__('Featured image', 'agenticdaisy-calendar')}
                                style={{ maxWidth: '150px', maxHeight: '150px', display: 'block', borderRadius: '4px', border: '1px solid #dcdcde', marginBottom: '8px' }}
                            />
                            <Button
                                isDestructive
                                isSecondary
                                onClick={() => { setFeaturedImageId(0); setFeaturedImageUrl(''); }}
                            >
                                {__('Remove Featured Image', 'agenticdaisy-calendar')}
                            </Button>
                        </div>
                    ) : (
                        <Button
                            isSecondary
                            onClick={() => {
                                const frame = wp.media({ multiple: false, library: { type: 'image' } });
                                frame.on('select', () => {
                                    const attachment = frame.state().get('selection').first().toJSON();
                                    setFeaturedImageId(attachment.id);
                                    setFeaturedImageUrl(attachment.url);
                                });
                                frame.open();
                            }}
                        >
                            {__('Set Featured Image', 'agenticdaisy-calendar')}
                        </Button>
                    )}
                </div>
                {/*
                  * When, before anything else about the event, and the date
                  * before the time (wordpress.org support: "put Date before
                  * Time, Time & Duration together, Date & Time & Repeat
                  * before other details"). WordPress's date-and-time picker
                  * always draws the time first, so the date is the calendar
                  * on its own and the start time sits beside the duration.
                  */}
                <div className="webcal-event-when">
                    <ToggleControl
                        label={__('All Day Event', 'agenticdaisy-calendar')}
                        checked={allDay}
                        onChange={(val) => {
                            setAllDay(val);
                            if (val) {
                                setDuration(1440);
                            } else {
                                setDuration(60);
                                // An all-day start has no time; save the one
                                // Start Time now shows.
                                setStart(withStartTime(start, splitStart(start)));
                            }
                        }}
                    />
                    <div className="webcal-datetime-picker webcal-event-date" style={{ marginTop: '12px' }}>
                        {/* Styled as the other field labels around it. */}
                        <label style={{ display: 'block', marginBottom: '8px', fontWeight: 600, fontSize: '11px', textTransform: 'uppercase' }}>
                            {__('Date', 'agenticdaisy-calendar')}
                        </label>
                        <DatePicker
                            currentDate={start}
                            onChange={(picked) => setStart(withStartDate(start, picked))}
                        />
                    </div>
                    {!allDay && (
                        <div className="webcal-event-time-row" style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', alignItems: 'flex-start', marginBottom: '16px' }}>
                            <div className="webcal-event-start-time">
                                <StartTimeInput
                                    label={__('Start Time', 'agenticdaisy-calendar')}
                                    value={splitStart(start)}
                                    onChange={(time) => setStart(withStartTime(start, time))}
                                    is12Hour={window.webcalApiSettings?.timeFormat !== '24'}
                                />
                            </div>
                            {/* Takes the rest of the row: the start time is narrower on 6.7+ than on 6.6. */}
                            <div className="webcal-event-duration" style={{ flex: '1 1 140px', minWidth: '140px' }}>
                                <TextControl
                                    label={__('Duration (minutes)', 'agenticdaisy-calendar')}
                                    type="number"
                                    value={duration}
                                    onChange={(val) => setDuration(parseInt(val))}
                                    help={errors.duration}
                                />
                            </div>
                        </div>
                    )}
                    <RRuleBuilder
                        value={rrule}
                        onChange={setRrule}
                        startDate={start}
                    />
                </div>
                <TextControl
                    label={__('Location', 'agenticdaisy-calendar')}
                    value={location}
                    onChange={setLocation}
                />
                {/*
                  * Virtual and hybrid events. Deliberately plain fields
                  * rather than a provider integration: a link and a name
                  * cover Zoom, Meet, Teams and everything else, and export
                  * as RFC 7986 CONFERENCE. Location stays usable alongside
                  * them, which is what makes an event hybrid.
                  */}
                <TextControl
                    type="url"
                    label={__('Online Meeting URL', 'agenticdaisy-calendar')}
                    value={conferenceUrl}
                    onChange={setConferenceUrl}
                    placeholder="https://"
                    help={__('Leave blank for an in-person event. Fill in both this and Location for a hybrid event.', 'agenticdaisy-calendar')}
                />
                {conferenceUrl !== '' && (
                    <TextControl
                        label={__('Meeting Provider', 'agenticdaisy-calendar')}
                        value={conferenceLabel}
                        onChange={setConferenceLabel}
                        placeholder={__('Zoom, Google Meet, Teams…', 'agenticdaisy-calendar')}
                        maxLength={60}
                    />
                )}
                <SelectControl
                    label={__('Visibility', 'agenticdaisy-calendar')}
                    value={access}
                    options={[
                        { label: __('Public', 'agenticdaisy-calendar'), value: 'P' },
                        { label: __('Private', 'agenticdaisy-calendar'), value: 'R' },
                        { label: __('Confidential', 'agenticdaisy-calendar'), value: 'C' },
                    ]}
                    onChange={setAccess}
                    help={{
                        P: __('Visible to everyone, including anonymous visitors.', 'agenticdaisy-calendar'),
                        R: __('Visible only to you.', 'agenticdaisy-calendar'),
                        C: __('Others see the time slot but not event details.', 'agenticdaisy-calendar'),
                    }[access]}
                />
                <CategoriesSelector
                    value={categoryIds}
                    onChange={setCategoryIds}
                />
                <PlaceSelector
                    kind="venues"
                    label={__('Venue', 'agenticdaisy-calendar')}
                    addLabel={__('Add a venue', 'agenticdaisy-calendar')}
                    fields={[
                        { name: 'address', label: __('Address', 'agenticdaisy-calendar') },
                        { name: 'city', label: __('City', 'agenticdaisy-calendar') },
                        { name: 'state', label: __('State or region', 'agenticdaisy-calendar') },
                        { name: 'zip', label: __('Postal code', 'agenticdaisy-calendar') },
                        { name: 'country', label: __('Country', 'agenticdaisy-calendar') },
                        { name: 'phone', label: __('Phone', 'agenticdaisy-calendar') },
                        { name: 'url', label: __('Website', 'agenticdaisy-calendar') },
                    ]}
                    value={venueId}
                    onChange={setVenueId}
                />
                <PlaceSelector
                    kind="organizers"
                    label={__('Organizer', 'agenticdaisy-calendar')}
                    addLabel={__('Add an organizer', 'agenticdaisy-calendar')}
                    fields={[
                        { name: 'email', label: __('Email', 'agenticdaisy-calendar') },
                        { name: 'phone', label: __('Phone', 'agenticdaisy-calendar') },
                        { name: 'url', label: __('Website', 'agenticdaisy-calendar') },
                    ]}
                    value={organizerId}
                    onChange={setOrganizerId}
                />
                {extraFields.length > 0 && (
                    <div className="webcal-extra-field-inputs" style={{ marginTop: '15px' }}>
                        {extraFields.map((field) => (
                            <p key={field.name}>
                                <label>
                                    {field.label}
                                    <br />
                                    {field.type === 'select' ? (
                                        <select
                                            className="widefat"
                                            aria-label={field.label}
                                            value={extras[field.name] || ''}
                                            onChange={(e) => setExtras({ ...extras, [field.name]: e.target.value })}
                                        >
                                            <option value="">{__('—', 'agenticdaisy-calendar')}</option>
                                            {(field.options || []).map((option) => (
                                                <option key={option} value={option}>{option}</option>
                                            ))}
                                        </select>
                                    ) : field.type === 'checkbox' ? (
                                        <input
                                            type="checkbox"
                                            aria-label={field.label}
                                            checked={extras[field.name] === '1'}
                                            onChange={(e) => setExtras({ ...extras, [field.name]: e.target.checked ? '1' : '' })}
                                        />
                                    ) : field.type === 'textarea' ? (
                                        <textarea
                                            className="widefat"
                                            rows={3}
                                            aria-label={field.label}
                                            value={extras[field.name] || ''}
                                            onChange={(e) => setExtras({ ...extras, [field.name]: e.target.value })}
                                        />
                                    ) : (
                                        <input
                                            type={field.type === 'number' ? 'number' : (field.type === 'date' ? 'date' : 'text')}
                                            className="widefat"
                                            aria-label={field.label}
                                            value={extras[field.name] || ''}
                                            onChange={(e) => setExtras({ ...extras, [field.name]: e.target.value })}
                                        />
                                    )}
                                </label>
                            </p>
                        ))}
                    </div>
                )}
                <TagSelector
                    value={tags}
                    onChange={setTags}
                />
                <ParticipantSelector
                    value={participants}
                    onChange={setParticipants}
                />
                <AttachmentSelector
                    value={attachments}
                    onChange={setAttachments}
                />
                <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', gap: '10px' }}>
                        {event && event.id > 0 && onDelete && (
                            <Button
                                variant="secondary"
                                isDestructive
                                onClick={() => {
                                    const message = event.rrule
                                        ? __('Are you sure you want to delete the entire series?', 'agenticdaisy-calendar')
                                        : __('Are you sure you want to delete this event?', 'agenticdaisy-calendar');
                                    if (window.confirm(message)) {
                                        onDelete(event.id);
                                    }
                                }}
                            >
                                <span className="dashicons dashicons-trash" style={{ marginRight: '4px' }} />
                                {event.rrule
                                    ? __('Delete Series', 'agenticdaisy-calendar')
                                    : __('Delete Event', 'agenticdaisy-calendar')}
                            </Button>
                        )}
                        {event && event.isInstanceEdit && onDeleteOccurrence && (
                            <Button
                                variant="secondary"
                                isDestructive
                                onClick={() => {
                                    if (window.confirm(__('Are you sure you want to delete this occurrence?', 'agenticdaisy-calendar'))) {
                                        onDeleteOccurrence(event.originalEventId, event.instanceDate);
                                    }
                                }}
                            >
                                <span className="dashicons dashicons-trash" style={{ marginRight: '4px' }} />
                                {__('Delete This Occurrence', 'agenticdaisy-calendar')}
                            </Button>
                        )}
                        {event && event.id > 0 && onDuplicate && (
                            <Button
                                isSecondary
                                onClick={() => onDuplicate(event)}
                            >
                                <span className="dashicons dashicons-admin-page" style={{ marginRight: '4px' }} />
                                {__('Duplicate', 'agenticdaisy-calendar')}
                            </Button>
                        )}
                        {event && event.id > 0 && (
                            <Button
                                isSecondary
                                href={`${window.webcalApiSettings?.root || '/wp-json/'}webcal/v1/events/${event.id}/export?_wpnonce=${window.webcalApiSettings?.nonce || ''}`}
                                target="_blank"
                            >
                                {__('Export ICS', 'agenticdaisy-calendar')}
                            </Button>
                        )}
                    </div>
                    <div style={{ display: 'flex', gap: '10px' }}>
                        <Button isSecondary onClick={onRequestClose}>
                            {__('Cancel', 'agenticdaisy-calendar')}
                        </Button>
                        <Button isPrimary onClick={handleSave}>
                            {__('Save Event', 'agenticdaisy-calendar')}
                        </Button>
                    </div>
                </div>
            </PanelBody>

            {/*
              * Registration hangs off a saved event id, so this only appears
              * once the event exists. Without the feature it renders an
              * upgrade notice; every route behind it is gated server-side.
              */}
            {event && event.id > 0 && <RsvpPanel eventId={event.id} />}
        </Modal>
    );
};

export default EventForm;
