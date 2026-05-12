import { useState, useEffect } from '@wordpress/element';
import { Button, Notice } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';

const formatDate = (dateStr) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
};

const formatTime = (dateStr, allDay) => {
    if (allDay) return __('All day', 'agenticdaisy-calendar');
    const date = new Date(dateStr);
    const hour12 = window.webcalApiSettings?.timeFormat !== '24';
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12 });
};

const SubmissionQueue = () => {
    const [submissions, setSubmissions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState(null);
    const [actionInProgress, setActionInProgress] = useState(null);

    const fetchSubmissions = () => {
        setLoading(true);
        apiFetch({ path: '/webcal/v1/submissions' })
            .then((data) => {
                setSubmissions(data);
                setLoading(false);
            })
            .catch((err) => {
                setNotice({ status: 'error', message: err.message || __('Failed to load submissions.', 'agenticdaisy-calendar') });
                setLoading(false);
            });
    };

    useEffect(() => {
        fetchSubmissions();
    }, []);

    const handleApprove = (id, title) => {
        setActionInProgress(id);
        setNotice(null);
        apiFetch({
            path: `/webcal/v1/submissions/${id}/approve`,
            method: 'POST',
        }).then(() => {
            setNotice({
                status: 'success',
                message: sprintf(
                    /* translators: %s: event title */
                    __('"%s" has been approved.', 'agenticdaisy-calendar'),
                    title
                ),
            });
            setActionInProgress(null);
            fetchSubmissions();
        }).catch((err) => {
            setNotice({ status: 'error', message: err.message });
            setActionInProgress(null);
        });
    };

    const handleReject = (id, title) => {
        if (!window.confirm(
            sprintf(
                /* translators: %s: event title */
                __('Are you sure you want to reject "%s"? This will permanently delete the event.', 'agenticdaisy-calendar'),
                title
            )
        )) {
            return;
        }

        setActionInProgress(id);
        setNotice(null);
        apiFetch({
            path: `/webcal/v1/submissions/${id}/reject`,
            method: 'POST',
        }).then(() => {
            setNotice({
                status: 'success',
                message: sprintf(
                    /* translators: %s: event title */
                    __('"%s" has been rejected.', 'agenticdaisy-calendar'),
                    title
                ),
            });
            setActionInProgress(null);
            fetchSubmissions();
        }).catch((err) => {
            setNotice({ status: 'error', message: err.message });
            setActionInProgress(null);
        });
    };

    // Simple sprintf polyfill for translatable strings
    const sprintf = (format, ...args) => {
        let i = 0;
        return format.replace(/%s/g, () => args[i++] || '');
    };

    if (loading) {
        return <p>{__('Loading submissions...', 'agenticdaisy-calendar')}</p>;
    }

    return (
        <div className="webcal-submission-queue">
            {notice && (
                <Notice status={notice.status} isDismissible onDismiss={() => setNotice(null)}>
                    {notice.message}
                </Notice>
            )}
            {submissions.length === 0 ? (
                <p className="webcal-submission-queue__empty">
                    {__('No pending submissions.', 'agenticdaisy-calendar')}
                </p>
            ) : (
                <table className="widefat striped">
                    <thead>
                        <tr>
                            <th>{__('Title', 'agenticdaisy-calendar')}</th>
                            <th>{__('Date/Time', 'agenticdaisy-calendar')}</th>
                            <th>{__('Location', 'agenticdaisy-calendar')}</th>
                            <th>{__('Submitted By', 'agenticdaisy-calendar')}</th>
                            <th>{__('Actions', 'agenticdaisy-calendar')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {submissions.map((event) => (
                            <tr key={event.id}>
                                <td>
                                    <strong>{event.title}</strong>
                                    {event.description && (
                                        <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>
                                            {event.description_format === 'html'
                                                ? <span dangerouslySetInnerHTML={{ __html: event.description.substring(0, 200) }} />
                                                : event.description.substring(0, 200)
                                            }
                                            {event.description.length > 200 && '...'}
                                        </div>
                                    )}
                                </td>
                                <td>
                                    {formatDate(event.start)}
                                    <br />
                                    {formatTime(event.start, event.allDay)}
                                </td>
                                <td>{event.location || '—'}</td>
                                <td>{event.submitted_by_display || event.createdBy}</td>
                                <td>
                                    <Button
                                        variant="primary"
                                        isSmall
                                        isBusy={actionInProgress === event.id}
                                        disabled={actionInProgress !== null}
                                        onClick={() => handleApprove(event.id, event.title)}
                                        style={{ marginRight: '8px' }}
                                    >
                                        {__('Approve', 'agenticdaisy-calendar')}
                                    </Button>
                                    <Button
                                        variant="secondary"
                                        isSmall
                                        isDestructive
                                        isBusy={actionInProgress === event.id}
                                        disabled={actionInProgress !== null}
                                        onClick={() => handleReject(event.id, event.title)}
                                    >
                                        {__('Reject', 'agenticdaisy-calendar')}
                                    </Button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </div>
    );
};

export default SubmissionQueue;
