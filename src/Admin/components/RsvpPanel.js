import { useState, useEffect } from '@wordpress/element';
import { PanelBody, ToggleControl, TextControl, Button, Notice, Spinner } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';

/**
 * The site's UTC offset in seconds. The organizer types wall-clock time in
 * the site's timezone, which is not necessarily the browser's, so neither
 * direction of the conversion can go through the browser's local zone.
 */
const siteOffsetSeconds = () => Math.round((window.webcalApiSettings?.gmtOffset ?? 0) * 3600);

/** Epoch seconds -> the "YYYY-MM-DDTHH:mm" a datetime-local input wants, in site time. */
export const toSiteInput = (epoch) => {
    if (!epoch) {
        return '';
    }
    return new Date((epoch + siteOffsetSeconds()) * 1000).toISOString().slice(0, 16);
};

/** "YYYY-MM-DDTHH:mm" in site time -> epoch seconds. */
export const fromSiteInput = (value) => {
    if (!value) {
        return null;
    }
    const asUtc = Date.parse(`${value}:00Z`);
    return Number.isNaN(asUtc) ? null : Math.round(asUtc / 1000) - siteOffsetSeconds();
};

/**
 * Registration settings and attendee list for one event (event_rsvp, Starter+).
 *
 * Ships in the shared admin bundle rather than a stripped premium one, the same
 * way conflict detection does. What it renders without the feature is an
 * upgrade notice, and every route it calls is gated server-side, so the free
 * build carries an inert shell and no paid functionality.
 *
 * Only meaningful for a saved event: registration hangs off an event id, and
 * there is none until the first save.
 */
const RsvpPanel = ({ eventId }) => {
    const features = window.webcalApiSettings?.features || {};
    const available = !!features.event_rsvp;

    const [registration, setRegistration] = useState(null);
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const load = () => {
        if (!available || !eventId) {
            setLoading(false);
            return;
        }

        Promise.all([
            apiFetch({ path: `/webcal/v1/events/${eventId}/registration` }),
            apiFetch({ path: `/webcal/v1/events/${eventId}/attendees` }),
        ])
            .then(([reg, list]) => {
                setRegistration(reg);
                setOrders(list.orders || []);
                setLoading(false);
            })
            .catch((err) => {
                setError(err?.message || __('Could not load registration.', 'agenticdaisy-calendar'));
                setLoading(false);
            });
    };

    useEffect(load, [eventId, available]);

    const save = (changes) => {
        setSaving(true);
        setError('');

        const next = { ...registration, ...changes };

        apiFetch({
            path: `/webcal/v1/events/${eventId}/registration`,
            method: 'POST',
            data: {
                enabled: next.enabled,
                capacity: next.capacity || 0,
                // Sent with an explicit zone so the server never has to guess.
                sale_start: next.sale_start ? new Date(next.sale_start * 1000).toISOString() : '',
                sale_end: next.sale_end ? new Date(next.sale_end * 1000).toISOString() : '',
            },
        })
            .then((reg) => {
                setRegistration(reg);
                setSaving(false);
            })
            .catch((err) => {
                setError(err?.message || __('Could not save registration.', 'agenticdaisy-calendar'));
                setSaving(false);
            });
    };

    const cancelOrder = (orderId) => {
        if (!window.confirm(__('Cancel this registration and release its place?', 'agenticdaisy-calendar'))) {
            return;
        }

        apiFetch({ path: `/webcal/v1/rsvp/${orderId}/cancel`, method: 'POST' })
            .then(load)
            .catch((err) => setError(err?.message || __('Could not cancel.', 'agenticdaisy-calendar')));
    };

    const checkIn = (orderId, attendeeId) => {
        setError('');

        apiFetch({
            path: `/webcal/v1/rsvp/${orderId}/attendees/${attendeeId}/checkin`,
            method: 'POST',
        })
            .then(load)
            .catch((err) => setError(err?.message || __('Could not check in.', 'agenticdaisy-calendar')));
    };

    if (!eventId) {
        return null;
    }

    if (!available) {
        return (
            <PanelBody title={__('Registration', 'agenticdaisy-calendar')} initialOpen={false}>
                <Notice status="info" isDismissible={false}>
                    {__(
                        'Let visitors RSVP to this event, with capacity limits and attendee check-in. Available on the Starter plan.',
                        'agenticdaisy-calendar'
                    )}
                </Notice>
            </PanelBody>
        );
    }

    return (
        <PanelBody title={__('Registration', 'agenticdaisy-calendar')} initialOpen={false}>
            {error && (
                <Notice status="error" onRemove={() => setError('')}>
                    {error}
                </Notice>
            )}

            {loading ? (
                <Spinner />
            ) : (
                <>
                    <ToggleControl
                        label={__('Accept registrations', 'agenticdaisy-calendar')}
                        checked={!!registration?.enabled}
                        disabled={saving}
                        onChange={(enabled) => save({ enabled })}
                    />

                    <TextControl
                        label={__('Capacity (blank for unlimited)', 'agenticdaisy-calendar')}
                        type="number"
                        min="0"
                        value={registration?.capacity ?? ''}
                        disabled={saving}
                        onChange={(value) =>
                            setRegistration({ ...registration, capacity: value === '' ? null : parseInt(value, 10) })
                        }
                        onBlur={() => save({})}
                    />

                    {registration?.capacity !== null && registration?.capacity !== undefined && (
                        <p>
                            {sprintf(
                                /* translators: 1: places taken, 2: total capacity */
                                __('%1$d of %2$d places taken', 'agenticdaisy-calendar'),
                                registration.seats_taken,
                                registration.capacity
                            )}
                        </p>
                    )}

                    <TextControl
                        label={__('Sign-ups open (blank for straight away)', 'agenticdaisy-calendar')}
                        type="datetime-local"
                        value={toSiteInput(registration?.sale_start)}
                        disabled={saving}
                        onChange={(value) => save({ sale_start: fromSiteInput(value) })}
                    />

                    <TextControl
                        label={__('Sign-ups close (blank for never)', 'agenticdaisy-calendar')}
                        type="datetime-local"
                        value={toSiteInput(registration?.sale_end)}
                        disabled={saving}
                        onChange={(value) => save({ sale_end: fromSiteInput(value) })}
                    />

                    <p className="description">
                        {__('Times are in the site timezone.', 'agenticdaisy-calendar')}
                    </p>

                    <h3>{__('Attendees', 'agenticdaisy-calendar')}</h3>

                    {orders.length === 0 ? (
                        <p>{__('Nobody has registered yet.', 'agenticdaisy-calendar')}</p>
                    ) : (
                        <>
                            <table className="widefat striped">
                                <thead>
                                    <tr>
                                        <th>{__('Name', 'agenticdaisy-calendar')}</th>
                                        <th>{__('Email', 'agenticdaisy-calendar')}</th>
                                        <th>{__('Status', 'agenticdaisy-calendar')}</th>
                                        <th>{__('Arrived', 'agenticdaisy-calendar')}</th>
                                        <th />
                                    </tr>
                                </thead>
                                <tbody>
                                    {orders.flatMap((order) => {
                                        const status =
                                            order.status === 'X'
                                                ? __('Cancelled', 'agenticdaisy-calendar')
                                                : __('Registered', 'agenticdaisy-calendar');

                                        // One row per admission, because that is what a door
                                        // list is: a person to tick off. An order for three
                                        // places is three rows, matching the CSV export. A
                                        // cancelled order keeps its own row so the numbers
                                        // still reconcile.
                                        const admissions = order.attendees || [];
                                        if (admissions.length === 0) {
                                            return [
                                                <tr key={`order-${order.order_id}`}>
                                                    <td>{order.name}</td>
                                                    <td>{order.email}</td>
                                                    <td>{status}</td>
                                                    <td />
                                                    <td />
                                                </tr>,
                                            ];
                                        }

                                        return admissions.map((attendee, index) => (
                                            <tr key={`attendee-${attendee.id}`}>
                                                <td>{attendee.name}</td>
                                                <td>{order.email}</td>
                                                <td>{status}</td>
                                                <td>
                                                    {attendee.checked_in ? (
                                                        <span>{__('Checked in', 'agenticdaisy-calendar')}</span>
                                                    ) : (
                                                        order.status !== 'X' && (
                                                            <Button
                                                                isSecondary
                                                                isSmall
                                                                onClick={() => checkIn(order.order_id, attendee.id)}
                                                            >
                                                                {__('Check in', 'agenticdaisy-calendar')}
                                                            </Button>
                                                        )
                                                    )}
                                                </td>
                                                <td>
                                                    {index === 0 && order.status !== 'X' && (
                                                        <Button
                                                            isDestructive
                                                            isSmall
                                                            onClick={() => cancelOrder(order.order_id)}
                                                        >
                                                            {__('Cancel', 'agenticdaisy-calendar')}
                                                        </Button>
                                                    )}
                                                </td>
                                            </tr>
                                        ));
                                    })}
                                </tbody>
                            </table>

                            <p>
                                <Button
                                    isSecondary
                                    href={`${window.webcalApiSettings?.root || '/wp-json/'}webcal/v1/events/${eventId}/attendees/export/csv?_wpnonce=${window.webcalApiSettings?.nonce || ''}`}
                                    target="_blank"
                                >
                                    {__('Export attendees (CSV)', 'agenticdaisy-calendar')}
                                </Button>
                            </p>
                        </>
                    )}

                    <p className="description">
                        {sprintf(
                            /* translators: %d: event id */
                            __('Add the form to a page with [webcalendar-rsvp event="%d"].', 'agenticdaisy-calendar'),
                            eventId
                        )}
                    </p>
                </>
            )}
        </PanelBody>
    );
};

export default RsvpPanel;
