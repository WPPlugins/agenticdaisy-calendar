import { useState, useRef } from '@wordpress/element';
import { TextControl, Button, ToggleControl, SelectControl, Notice } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';
import DescriptionEditor from './DescriptionEditor';
import CategorySelector from './CategorySelector';

export function toLocalISO(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
}

const SubmitEventForm = () => {
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [start, setStart] = useState(toLocalISO(new Date()));
    const [allDay, setAllDay] = useState(false);
    const [duration, setDuration] = useState(60);
    const [location, setLocation] = useState('');
    const [categoryId, setCategoryId] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState(null);
    const [error, setError] = useState(null);
    const descRef = useRef(null);

    const handleSubmit = (e) => {
        e.preventDefault();
        setError(null);
        setSuccess(null);

        if (!title.trim()) {
            setError(__('Title is required.', 'agenticdaisy-calendar'));
            return;
        }
        if (!start) {
            setError(__('Start date is required.', 'agenticdaisy-calendar'));
            return;
        }

        setSubmitting(true);

        const data = {
            title: title.trim(),
            description: descRef.current ? descRef.current.getHTML() : description,
            start,
            allDay,
            duration: allDay ? 1440 : parseInt(duration, 10) || 60,
            location: location.trim(),
        };
        if (categoryId) {
            data.category_id = parseInt(categoryId, 10);
        }

        apiFetch({
            path: '/webcal/v1/events/submit',
            method: 'POST',
            data,
        }).then((response) => {
            setSuccess(response.message || __('Your event has been submitted for review.', 'agenticdaisy-calendar'));
            // Reset form
            setTitle('');
            setDescription('');
            setStart(toLocalISO(new Date()));
            setAllDay(false);
            setDuration(60);
            setLocation('');
            setCategoryId('');
            if (descRef.current) {
                descRef.current.clearContent();
            }
            setSubmitting(false);
        }).catch((err) => {
            setError(err.message || __('An error occurred while submitting your event.', 'agenticdaisy-calendar'));
            setSubmitting(false);
        });
    };

    const durationOptions = [
        { label: __('15 minutes', 'agenticdaisy-calendar'), value: '15' },
        { label: __('30 minutes', 'agenticdaisy-calendar'), value: '30' },
        { label: __('45 minutes', 'agenticdaisy-calendar'), value: '45' },
        { label: __('1 hour', 'agenticdaisy-calendar'), value: '60' },
        { label: __('1.5 hours', 'agenticdaisy-calendar'), value: '90' },
        { label: __('2 hours', 'agenticdaisy-calendar'), value: '120' },
        { label: __('3 hours', 'agenticdaisy-calendar'), value: '180' },
        { label: __('4 hours', 'agenticdaisy-calendar'), value: '240' },
        { label: __('8 hours', 'agenticdaisy-calendar'), value: '480' },
    ];

    return (
        <div className="webcal-submit-form">
            <h2>{__('Submit an Event', 'agenticdaisy-calendar')}</h2>
            {success && (
                <Notice status="success" isDismissible onDismiss={() => setSuccess(null)}>
                    {success}
                </Notice>
            )}
            {error && (
                <Notice status="error" isDismissible onDismiss={() => setError(null)}>
                    {error}
                </Notice>
            )}
            <form onSubmit={handleSubmit}>
                <div className="webcal-submit-form__field">
                    <TextControl
                        label={__('Title', 'agenticdaisy-calendar') + ' *'}
                        value={title}
                        onChange={setTitle}
                        required
                    />
                </div>
                <div className="webcal-submit-form__field">
                    <label className="components-base-control__label">{__('Description', 'agenticdaisy-calendar')}</label>
                    <DescriptionEditor
                        ref={descRef}
                        content={description}
                        onChange={setDescription}
                    />
                </div>
                <div className="webcal-submit-form__field">
                    <label className="components-base-control__label">{__('Start Date & Time', 'agenticdaisy-calendar') + ' *'}</label>
                    <input
                        type="datetime-local"
                        className="components-text-control__input"
                        value={start}
                        onChange={(e) => setStart(e.target.value)}
                        required
                    />
                </div>
                <div className="webcal-submit-form__field">
                    <ToggleControl
                        label={__('All Day Event', 'agenticdaisy-calendar')}
                        checked={allDay}
                        onChange={setAllDay}
                    />
                </div>
                {!allDay && (
                    <div className="webcal-submit-form__field">
                        <SelectControl
                            label={__('Duration', 'agenticdaisy-calendar')}
                            value={String(duration)}
                            options={durationOptions}
                            onChange={(val) => setDuration(parseInt(val, 10))}
                        />
                    </div>
                )}
                <div className="webcal-submit-form__field">
                    <TextControl
                        label={__('Location', 'agenticdaisy-calendar')}
                        value={location}
                        onChange={setLocation}
                    />
                </div>
                <div className="webcal-submit-form__field">
                    <CategorySelector
                        value={categoryId}
                        onChange={setCategoryId}
                    />
                </div>
                <div className="webcal-submit-form__actions">
                    <Button
                        variant="primary"
                        type="submit"
                        isBusy={submitting}
                        disabled={submitting}
                    >
                        {submitting ? __('Submitting...', 'agenticdaisy-calendar') : __('Submit Event', 'agenticdaisy-calendar')}
                    </Button>
                </div>
            </form>
        </div>
    );
};

export default SubmitEventForm;
