import { useState, useEffect, useRef } from '@wordpress/element';
import {
    TextControl,
    SelectControl,
    ToggleControl,
    Button,
    Modal,
    PanelBody,
    DatePicker,
    DateTimePicker,
    Notice
} from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import RRuleBuilder from './RRuleBuilder';
import ParticipantSelector from './ParticipantSelector';
import AttachmentSelector from './AttachmentSelector';
import CategorySelector from './CategorySelector';
import DescriptionEditor from './DescriptionEditor';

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

const EventForm = ({ event, isOpen, onRequestClose, onSave, onDelete, onDuplicate, saveError }) => {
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
    const [categoryId, setCategoryId] = useState('');
    const [featuredImageId, setFeaturedImageId] = useState(0);
    const [featuredImageUrl, setFeaturedImageUrl] = useState('');
    const [errors, setErrors] = useState({});

    const currentUser = window.webcalApiSettings?.currentUser || '';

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
            setCategoryId(event.category_id || '');
            setFeaturedImageId(event.featured_image_id || 0);
            setFeaturedImageUrl(event.featured_image_url || '');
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
            setCategoryId('');
            setFeaturedImageId(0);
            setFeaturedImageUrl('');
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
        category_id: categoryId,
        featured_image_id: featuredImageId || 0,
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
            title={event ? __('Edit Event', 'agenticdaisy-calendar') : __('Create Event', 'agenticdaisy-calendar')}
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
                <TextControl
                    label={__('Location', 'agenticdaisy-calendar')}
                    value={location}
                    onChange={setLocation}
                />
                <ToggleControl
                    label={__('All Day Event', 'agenticdaisy-calendar')}
                    checked={allDay}
                    onChange={(val) => {
                        setAllDay(val);
                        if (val) setDuration(1440);
                        else setDuration(60);
                    }}
                />
                <div className="webcal-datetime-picker">
                    <label>{allDay ? __('Start Date', 'agenticdaisy-calendar') : __('Start Date & Time', 'agenticdaisy-calendar')}</label>
                    {allDay ? (
                        <DatePicker
                            currentDate={start}
                            onChange={setStart}
                        />
                    ) : (
                        <DateTimePicker
                            currentDate={start}
                            onChange={setStart}
                            is12Hour={window.webcalApiSettings?.timeFormat !== '24'}
                        />
                    )}
                </div>
                {!allDay && (
                    <TextControl
                        label={__('Duration (minutes)', 'agenticdaisy-calendar')}
                        type="number"
                        value={duration}
                        onChange={(val) => setDuration(parseInt(val))}
                        help={errors.duration}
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
                <RRuleBuilder
                    value={rrule}
                    onChange={setRrule}
                    startDate={start}
                />
                <CategorySelector
                    value={categoryId}
                    onChange={setCategoryId}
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
                                    if (window.confirm(__('Are you sure you want to delete this event?', 'agenticdaisy-calendar'))) {
                                        onDelete(event.id);
                                    }
                                }}
                            >
                                <span className="dashicons dashicons-trash" style={{ marginRight: '4px' }} />
                                {__('Delete Event', 'agenticdaisy-calendar')}
                            </Button>
                        )}
                        {event && event.id > 0 && onDuplicate && (
                            <Button
                                isSecondary
                                onClick={() => onDuplicate(buildEventData({ id: 0, title: title + ' (' + __('Copy', 'agenticdaisy-calendar') + ')' }))}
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
        </Modal>
    );
};

export default EventForm;
