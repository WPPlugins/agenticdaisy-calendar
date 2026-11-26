import { render, useState, useEffect, useRef, useCallback, useMemo } from '@wordpress/element';
import Calendar from '@toast-ui/calendar';
import '@toast-ui/calendar/dist/toastui-calendar.min.css';
import './frontend.css';
import apiFetch from '@wordpress/api-fetch';
import { __, _n, sprintf } from '@wordpress/i18n';
import { formatPopupDetailDate } from './popupDate';
import { buildAddEventUrl, buildEditEventUrl } from './addEventLink';
import { findPopupEvent } from './popupEvent';
import { normalizeShowHolidays, holidaysShownIn, HOLIDAY_LAYER } from './holidayDisplay';
import { normalizeListStart, listAnchor, stepListAnchor, listRangeParams, listTitle } from './listWindow';
import { parseCategoryIds, inCategories, eventCategoryIds, hiddenByLegend, printKeyFilter } from './categoryList';
import { normalizeListMode, normalizeListHeight, mergeFeedEvents, feedHasMore } from './listFeed';
import { printCalendar } from './printCalendar';
import { buildShareLinks } from './shareLinks';
import { popupDetails } from './popupDetails';
import { addToCalendarLocation, conferenceHref, conferenceLinkHtml, joinOnlineText } from './conferenceLink';
import { calendarHeight, onSeeMoreOpened, MONTH_MORE_THEME, MONTH_MORE_TEMPLATES } from './monthMore';
import { eventDetailsHtml, hasEventDetails } from './eventDetails';

const isHour12 = () => window.webcalApiSettings?.timeFormat !== '24';

// Return '#fff' or '#000' for readable text on the given background hex color.
const contrastTextColor = (hex) => {
    if (!hex || hex[0] !== '#') return '#fff';
    const c = hex.length === 4
        ? [parseInt(hex[1] + hex[1], 16), parseInt(hex[2] + hex[2], 16), parseInt(hex[3] + hex[3], 16)]
        : [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    const luminance = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
    return luminance > 0.5 ? '#000' : '#fff';
};

const DownloadIcon = ({ size = 16 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ verticalAlign: 'text-bottom', marginRight: '4px' }}>
        <path d="M12 3v12m0 0l-4-4m4 4l4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

const PrintIcon = ({ size = 16 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ verticalAlign: 'text-bottom', marginRight: '4px' }}>
        <path d="M6 9V2h12v7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="6" y="14" width="12" height="8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

const PlusIcon = ({ size = 16 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ verticalAlign: 'text-bottom', marginRight: '4px' }}>
        <path d="M12 5v14m-7-7h14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

const downloadIconSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="vertical-align:text-bottom;margin-right:4px"><path d="M12 3v12m0 0l-4-4m4 4l4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * Format a Date to Google Calendar's required YYYYMMDDTHHMMSSZ format (UTC).
 */
const toGCalDate = (dateStr) => {
    const d = new Date(dateStr);
    return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
};

/**
 * Build "Add to Calendar" links for Google, Outlook, and Yahoo.
 * Returns an HTML string with styled links.
 */
const buildAddToCalendarLinks = (event) => {
    const title = encodeURIComponent(event.title || '');
    const startDate = event.start;
    const endDate = event.end || event.start;
    const description = encodeURIComponent(event.body || '');
    const location = encodeURIComponent(event.location || '');

    const gStart = toGCalDate(startDate);
    const gEnd = toGCalDate(endDate);

    const googleUrl = `https://www.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${gStart}/${gEnd}&details=${description}&location=${location}`;

    const outlookStart = new Date(startDate).toISOString();
    const outlookEnd = new Date(endDate).toISOString();
    const outlookUrl = `https://outlook.live.com/calendar/0/action/compose?subject=${title}&startdt=${outlookStart}&enddt=${outlookEnd}&body=${description}&location=${location}`;

    const yahooSt = toGCalDate(startDate);
    // Yahoo uses duration in HHMM format
    const durMs = new Date(endDate) - new Date(startDate);
    const durH = String(Math.floor(durMs / 3600000)).padStart(2, '0');
    const durM = String(Math.floor((durMs % 3600000) / 60000)).padStart(2, '0');
    const yahooUrl = `https://calendar.yahoo.com/?v=60&title=${title}&st=${yahooSt}&dur=${durH}${durM}&desc=${description}&in_loc=${location}`;

    const linkStyle = 'color:#2271b1;text-decoration:underline;font-size:12px;margin-right:12px;font-weight:500';

    return `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px 0">`
        + `<a href="${googleUrl}" target="_blank" rel="noopener noreferrer" style="${linkStyle}" title="Add to Google Calendar">Google</a>`
        + `<a href="${outlookUrl}" target="_blank" rel="noopener noreferrer" style="${linkStyle}" title="Add to Outlook">Outlook</a>`
        + `<a href="${yahooUrl}" target="_blank" rel="noopener noreferrer" style="${linkStyle}" title="Add to Yahoo Calendar">Yahoo</a>`
        + `</div>`;
};

/**
 * Build a "View Map" link for an event's location.
 * Uses Google Maps when an API key is configured, otherwise OpenStreetMap.
 * Returns empty string if no location.
 */
const buildMapLink = (event) => {
    const location = event.location || '';
    // Map Provider "None" (Settings): the location is shown as text only.
    if (!location || window.webcalApiSettings?.mapProvider === 'none') return '';
    const encoded = encodeURIComponent(location);
    if (window.webcalApiSettings?.mapProvider === 'google' && window.webcalApiSettings?.googleMapsApiKey) {
        const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encoded}`;
        return `<a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" style="color:#2271b1;text-decoration:underline;font-size:12px;font-weight:500">${__('View on Google Maps', 'agenticdaisy-calendar')} &#x2197;</a>`;
    }
    const mapsUrl = `https://www.openstreetmap.org/search?query=${encoded}`;
    return `<a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" style="color:#2271b1;text-decoration:underline;font-size:12px;font-weight:500">${__('View on OpenStreetMap', 'agenticdaisy-calendar')} &#x2197;</a>`;
};

const formatCalendarTime = (date) => {
    const d = date instanceof Date ? date : date.toDate();
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: isHour12() });
};

const formatTime = (dateStr, allDay) => {
    if (allDay) return __('All day', 'agenticdaisy-calendar');
    const date = new Date(dateStr);
    return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: isHour12() });
};

const formatDateFull = (dateStr) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
};

const formatDateShort = (dateStr) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
};

const getDateKey = (dateStr) => {
    const d = new Date(dateStr);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * A single compact multi-select dropdown of colored, checkable options.
 * Reused for both the Categories and Layers filters.
 *
 * @param {object}   props
 * @param {string}   props.label        Button label ("Categories" / "Layers").
 * @param {Array}    props.options      [{ key, reactKey, name, color }].
 * @param {Set}      props.hidden       Keys currently hidden.
 * @param {Function} props.onToggle     (key) => void.
 * @param {Function} props.onSelectAll  () => void.
 * @param {Function} props.onSelectNone () => void.
 */
const FilterDropdown = ({ label, options, hidden, onToggle, onSelectAll, onSelectNone }) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const rootRef = useRef(null);

    // Close the panel on an outside click or the Escape key.
    useEffect(() => {
        if (!open) return undefined;
        const onDocClick = (e) => {
            if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
        };
        const onKey = (e) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('mousedown', onDocClick);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDocClick);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    if (!options || options.length === 0) return null;

    const needle = query.trim().toLowerCase();
    const shown = needle ? options.filter(o => o.name.toLowerCase().includes(needle)) : options;
    const hiddenCount = options.filter(o => hidden.has(o.key)).length;
    let summary;
    if (hiddenCount === 0) {
        summary = __('All', 'agenticdaisy-calendar');
    } else if (hiddenCount === options.length) {
        summary = __('None', 'agenticdaisy-calendar');
    } else {
        // translators: %d is the number of hidden items.
        summary = sprintf( _n( '%d hidden', '%d hidden', hiddenCount, 'agenticdaisy-calendar' ), hiddenCount );
    }

    return (
        <div className="webcal-category-filter" ref={rootRef}>
            <button
                type="button"
                className="webcal-category-filter__toggle"
                aria-haspopup="true"
                aria-expanded={open}
                onClick={() => setOpen(o => !o)}
            >
                <span>{label}: {summary}</span>
                <span className="webcal-category-filter__caret" aria-hidden="true">▾</span>
            </button>
            {open && (
                <div className="webcal-category-filter__panel" role="dialog" aria-label={label}>
                    {options.length > 8 && (
                        <input
                            type="search"
                            className="webcal-category-filter__search"
                            placeholder={__('Search…', 'agenticdaisy-calendar')}
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            /* eslint-disable-next-line jsx-a11y/no-autofocus */
                            autoFocus
                        />
                    )}
                    <div className="webcal-category-filter__list">
                        {shown.map(o => (
                            <label key={o.reactKey} className="webcal-category-legend__item">
                                <input
                                    type="checkbox"
                                    checked={!hidden.has(o.key)}
                                    onChange={() => onToggle(o.key)}
                                />
                                <span className="webcal-category-dot" style={{ backgroundColor: o.color }}></span>
                                {o.name}
                            </label>
                        ))}
                        {shown.length === 0 && (
                            <div className="webcal-category-filter__empty">{__('No matches', 'agenticdaisy-calendar')}</div>
                        )}
                    </div>
                    <div className="webcal-category-filter__actions">
                        <button type="button" className="webcal-category-legend__link" onClick={onSelectAll}>{__('Select all', 'agenticdaisy-calendar')}</button>
                        {' / '}
                        <button type="button" className="webcal-category-legend__link" onClick={onSelectNone}>{__('None', 'agenticdaisy-calendar')}</button>
                    </div>
                </div>
            )}
        </div>
    );
};

/**
 * Server-side facet filters above the calendar.
 *
 * Deliberately offers neither category nor keyword: the legend below already
 * filters by category (with colors and multi-select) and the toolbar's
 * search box already filters by keyword instantly. Duplicating either as a
 * second, differently-behaved control would be worse than not having it.
 * What is left is what the browser cannot do on its own — tags, and the
 * venue/organizer entities that the event payload does not carry.
 *
 * Each select renders only when the site has something to pick, so a
 * calendar with no tags and no imported venues shows no bar at all.
 */
const FilterBar = ({ tags, venues, organizers, value, onChange, canFilterByPlace }) => {
    const showTags = tags.length > 0;
    const showVenues = canFilterByPlace && venues.length > 0;
    const showOrganizers = canFilterByPlace && organizers.length > 0;

    if (!showTags && !showVenues && !showOrganizers) return null;

    const active = value.tag !== '' || value.venue !== '' || value.organizer !== '';

    const select = (key, label, options) => (
        <label className="webcal-filter-bar__field">
            <span className="webcal-filter-bar__label">{label}</span>
            <select
                className="webcal-filter-bar__select"
                value={value[key]}
                onChange={(e) => onChange({ ...value, [key]: e.target.value })}
            >
                <option value="">{__('All', 'agenticdaisy-calendar')}</option>
                {options.map(o => (
                    <option key={o.id} value={String(o.id)}>{o.name}</option>
                ))}
            </select>
        </label>
    );

    return (
        <div className="webcal-filter-bar" role="group" aria-label={__('Filter events', 'agenticdaisy-calendar')}>
            {showTags && select('tag', __('Tag', 'agenticdaisy-calendar'), tags)}
            {showVenues && select('venue', __('Venue', 'agenticdaisy-calendar'), venues)}
            {showOrganizers && select('organizer', __('Organizer', 'agenticdaisy-calendar'), organizers)}
            {active && (
                <button
                    type="button"
                    className="webcal-filter-bar__clear"
                    onClick={() => onChange({ tag: '', venue: '', organizer: '' })}
                >
                    {__('Clear filters', 'agenticdaisy-calendar')}
                </button>
            )}
        </div>
    );
};

/** Category legend: a Categories dropdown and (when present) a Layers dropdown.
 *  Category and layer visibility are independent axes — an event shows only
 *  when both its category and its calendar (layer) are selected. */
const CategoryLegend = ({ categories, hiddenCategories, hasUncategorized, hiddenLayers, events = [],
    showLayers = true, showHolidayLayer = true,
    onToggle, onToggleLayer, onShowAll, onHideAll, onShowAllLayers, onHideAllLayers }) => {
    // Show Layers Filter off: no Layers filter at all. Holidays hidden in this
    // view: not offered as a layer either.
    const layers = showLayers
        ? (window.webcalApiSettings?.layers || []).filter(l => showHolidayLayer || l.layerUser !== HOLIDAY_LAYER)
        : [];

    const categoryOptions = [
        ...categories.map(c => ({ key: c.id, reactKey: String(c.id), name: c.name, color: c.color || '#0073aa' })),
        ...(hasUncategorized ? [{ key: null, reactKey: '__uncategorized__', name: __('Uncategorized', 'agenticdaisy-calendar'), color: '#a7aaad' }] : []),
    ];
    const layerOptions = layers.map(l => ({ key: l.layerUser, reactKey: l.layerUser, name: l.name, color: l.color }));

    if (categoryOptions.length === 0 && layerOptions.length === 0) return null;
    const inView = printKeyFilter(events);

    return (
        <div className="webcal-category-legend">
            <FilterDropdown
                label={__('Categories', 'agenticdaisy-calendar')}
                options={categoryOptions}
                hidden={hiddenCategories}
                onToggle={onToggle}
                onSelectAll={onShowAll}
                onSelectNone={onHideAll}
            />
            <FilterDropdown
                label={__('Layers', 'agenticdaisy-calendar')}
                options={layerOptions}
                hidden={hiddenLayers}
                onToggle={onToggleLayer}
                onSelectAll={onShowAllLayers}
                onSelectNone={onHideAllLayers}
            />
            {/* Static color key for printing — the interactive dropdowns are
                hidden on paper. Only what the printed events use. */}
            <div className="webcal-category-legend__print" aria-hidden="true">
                {categoryOptions.filter(o => !hiddenCategories.has(o.key) && inView.category(o.key)).map(o => (
                    <span key={o.reactKey} className="webcal-category-legend__item">
                        <span className="webcal-category-dot" style={{ backgroundColor: o.color }}></span>
                        {o.name}
                    </span>
                ))}
                {layerOptions.filter(o => !hiddenLayers.has(o.key) && inView.layer(o.key)).map(o => (
                    <span key={o.reactKey} className="webcal-category-legend__item">
                        <span className="webcal-category-dot" style={{ backgroundColor: o.color }}></span>
                        {o.name}
                    </span>
                ))}
            </div>
        </div>
    );
};

/**
 * The end of a continuous list: loads the next window when it scrolls into
 * view, or says the feed is complete.
 *
 * The trigger is a real button, so the feed works from the keyboard and
 * where IntersectionObserver is missing; the observer just presses it for
 * the visitor as they scroll. It watches the list's own scroll box when the
 * list has a height limit, and the page otherwise.
 */
const FeedFooter = ({ status, onMore, scrollRootRef, endText }) => {
    const sentinelRef = useRef(null);

    useEffect(() => {
        if (!status.hasMore || status.loadingMore || !sentinelRef.current
            || typeof window.IntersectionObserver === 'undefined') {
            return undefined;
        }
        const observer = new window.IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) onMore();
            },
            { root: scrollRootRef.current || null, rootMargin: '200px 0px' }
        );
        observer.observe(sentinelRef.current);
        return () => observer.disconnect();
    }, [status.hasMore, status.loadingMore, onMore, scrollRootRef]);

    if (status.loadingMore) {
        return <div className="webcal-agenda__more" role="status">{__('Loading more events…', 'agenticdaisy-calendar')}</div>;
    }
    if (status.hasMore) {
        return (
            <div ref={sentinelRef} className="webcal-agenda__more">
                <button type="button" className="button" onClick={onMore}>{__('Load more events', 'agenticdaisy-calendar')}</button>
            </div>
        );
    }
    return <div className="webcal-agenda__end">{endText}</div>;
};

/**
 * "Edit" for those the REST API says may edit this event (its can_edit), to
 * the admin calendar's form for it and back to this page, and "Duplicate" for
 * those who may create events. Both are checked again by the REST API.
 */
const EditEventLink = ({ event, className }) => {
    const adminUrl = window.webcalApiSettings?.adminEventsUrl;
    const canEdit = event.can_edit && adminUrl;
    if (!canEdit && !canDuplicate(event)) return null;
    const link = (duplicate) => buildEditEventUrl(adminUrl, {
        id: event.id,
        occurrence: event.rrule ? event.start : '',
        returnUrl: window.location.href,
        duplicate,
    });
    return (
        <div className={className}>
            {canEdit && (
                <a className="webcal-edit-event-link" style={{ marginRight: '12px' }}
                   onClick={(e) => e.stopPropagation()}
                   href={link(false)}>
                    {__('Edit', 'agenticdaisy-calendar')}
                </a>
            )}
            {canDuplicate(event) && (
                <a className="webcal-duplicate-event-link"
                   onClick={(e) => e.stopPropagation()}
                   href={link(true)}>
                    {__('Duplicate', 'agenticdaisy-calendar')}
                </a>
            )}
        </div>
    );
};

/**
 * "Duplicate" (copy to other dates) for anyone who may create events. The
 * duplicate endpoint checks the capability and read access again. Holidays
 * are an overlay, not something to copy.
 */
const canDuplicate = (event) => Boolean(window.webcalApiSettings?.canEdit)
    && Boolean(window.webcalApiSettings?.adminEventsUrl)
    && !event.isHoliday;

/** An attribute value for HTML built as a string. */
const attr = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

/**
 * The event's image as a small square beside its entry in List view and
 * Upcoming Events (wordpress.org support: "appear on the left of each entry
 * ... with the option to disable it"). When some entry in the list has an
 * image, one without gets an empty slot of the same size, so the titles
 * still line up.
 */
const EventThumb = ({ event, reserve }) => {
    if (event.featured_image_thumb_url) {
        return (
            <img
                className="webcal-event-thumb"
                src={event.featured_image_thumb_url}
                alt=""
                width="48"
                height="48"
                loading="lazy"
            />
        );
    }
    return reserve ? <span className="webcal-event-thumb webcal-event-thumb--empty" aria-hidden="true"></span> : null;
};

/** Agenda/list view — chronological event list grouped by date. */
/**
 * "Join online" for an event with an Online Meeting URL, as its page and the
 * popups offer (wordpress.org support: "I put a YouTube link in the URL
 * field but it doesn't appear in the popup"). Following it leaves the row as
 * it is rather than folding it shut.
 */
const ConferenceLink = ({ event }) => {
    const href = conferenceHref(event);
    if (!href) return null;
    return (
        <div className="webcal-conference-link">
            <a href={href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
                {joinOnlineText(event.conference_label)} &#x2197;
            </a>
        </div>
    );
};

/**
 * Categories, venue, organizer and custom fields, as the popups show them.
 * Following one of its links leaves the row open.
 */
const EventDetails = ({ event }) => {
    const html = eventDetailsHtml(event);
    if (!html) return null;
    return (
        <div
            className="webcal-event-details-wrap"
            onClick={(e) => { if (e.target.closest('a')) e.stopPropagation(); }}
            dangerouslySetInnerHTML={{ __html: html }}
        />
    );
};

const AgendaView = ({ events, loading, footer = null, emptyText, showImages = true }) => {
    const [expandedId, setExpandedId] = useState(null);

    if (loading) {
        return (
            <div className="webcal-frontend-loading" style={{ position: 'relative', minHeight: '200px' }}>
                <span className="webcal-frontend-loading__spinner"></span>
                {__('Loading events...', 'agenticdaisy-calendar')}
            </div>
        );
    }

    if (!events || events.length === 0) {
        return (
            <>
                {emptyText !== '' && (
                    <div className="webcal-agenda__empty">{emptyText || __('No events in this period.', 'agenticdaisy-calendar')}</div>
                )}
                {footer}
            </>
        );
    }

    // Sort events chronologically
    const sorted = [...events].sort((a, b) => new Date(a.start) - new Date(b.start));
    const thumbs = showImages && sorted.some(e => e.featured_image_thumb_url);

    // Group by date
    const groups = [];
    let currentDateKey = null;
    let currentGroup = null;
    for (const event of sorted) {
        const dk = getDateKey(event.start);
        if (dk !== currentDateKey) {
            currentDateKey = dk;
            currentGroup = { dateKey: dk, dateLabel: formatDateFull(event.start), events: [] };
            groups.push(currentGroup);
        }
        currentGroup.events.push(event);
    }

    const toggleExpand = (key) => {
        setExpandedId(prev => prev === key ? null : key);
    };

    return (
        <div className="webcal-agenda">
            {groups.map(group => (
                <div key={group.dateKey} className="webcal-agenda__date-group">
                    <div className="webcal-agenda__date-header">{group.dateLabel}</div>
                    {group.events.map(event => {
                        const eventKey = `${event.id}-${event.start}`;
                        const isExpanded = expandedId === eventKey;
                        const color = event.category_color || '#0073aa';

                        return (
                            <div key={eventKey} className="webcal-agenda__event" onClick={() => toggleExpand(eventKey)}>
                                <div className="webcal-agenda__event-row">
                                    {thumbs && <EventThumb event={event} reserve />}
                                    <span className="webcal-category-dot" style={{ backgroundColor: color }}></span>
                                    <span className="webcal-agenda__event-time">
                                        {formatTime(event.start, event.allDay)}
                                    </span>
                                    <span className="webcal-agenda__event-title">{event.title}</span>
                                    {event.location && (
                                        <span className="webcal-agenda__event-location">{event.location}</span>
                                    )}
                                </div>
                                {isExpanded && ((event.featured_image_url && !showImages) || event.description || conferenceHref(event) || event.url || event.can_edit || canDuplicate(event) || hasEventDetails(event) || (event.attachments && event.attachments.length > 0)) && (
                                    <div className="webcal-agenda__event-details">
                                        {/* With thumbnails on, the row already shows it. */}
                                        {event.featured_image_url && !showImages && (
                                            <img
                                                src={event.featured_image_url}
                                                alt={event.title}
                                                className="webcal-agenda__event-image"
                                            />
                                        )}
                                        {event.description && (
                                            event.description_format === 'html'
                                                ? <div className="webcal-agenda__event-description"
                                                       dangerouslySetInnerHTML={{ __html: event.description }} />
                                                : <p className="webcal-agenda__event-description">{event.description}</p>
                                        )}
                                        <EventDetails event={event} />
                                        <EventAttachments attachments={event.attachments} />
                                        <ConferenceLink event={event} />
                                        {/* As the month, week and day popups and Upcoming Events offer. */}
                                        {event.url && (
                                            <div className="webcal-agenda__event-link">
                                                <a href={event.url} onClick={(e) => e.stopPropagation()}>
                                                    {__('View Event Details', 'agenticdaisy-calendar')} &rarr;
                                                </a>
                                            </div>
                                        )}
                                        <EditEventLink event={event} className="webcal-agenda__event-edit" />
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            ))}
            {footer}
        </div>
    );
};

const FrontendApp = ({ view: initialView, category, user, initialMonth, users, showCategories, showFilters, listStart: listStartProp, listMode: listModeProp, listHeight: listHeightProp, showToolbar = true, showPrint = true, showImages = true, showLayers = true, showHolidays: showHolidaysProp = 'true' }) => {
    const holidayMode = normalizeShowHolidays(showHolidaysProp);
    // The calendar the Print button prints, rather than the whole page.
    const rootRef = useRef(null);
    // A continuous list starts today and appends 30-day windows; a paged one
    // shows one window (a month, or 30 days) at a time.
    const continuous = normalizeListMode(listModeProp) === 'continuous';
    const listStart = continuous ? 'today' : normalizeListStart(listStartProp);
    const listHeight = normalizeListHeight(listHeightProp);
    const listScrollRef = useRef(null);
    // Where the feed began and the anchor of the next window to load.
    const feedRef = useRef({ start: null, next: null });
    const loadingMoreRef = useRef(false);
    const [feedStatus, setFeedStatus] = useState({ hasMore: false, loadingMore: false });
    // The page's own category restriction (block attribute / shortcode),
    // distinct from the legend, which the visitor toggles within it.
    const categoryIds = useMemo(() => parseCategoryIds(category), [category]);
    const calendarRef = useRef(null);
    const containerRef = useRef(null);
    const allEventsRef = useRef([]);
    // Which fetch is current. Responses arrive in whatever order the network
    // gives them, and the last one to land used to win outright: apply a
    // filter while an earlier, slower request is still open and that older
    // response overwrites the filtered results when it finally returns. The
    // filter appears to work and then silently undoes itself.
    const fetchSeqRef = useRef(0);
    const currentRangeRef = useRef({ start: null, end: null });
    const [title, setTitle] = useState('');
    const [currentView, setCurrentView] = useState(initialView || 'month');
    const [loading, setLoading] = useState(true);
    const [categories, setCategories] = useState([]);
    const [hiddenCategories, setHiddenCategories] = useState(new Set());
    const hiddenCategoriesRef = useRef(new Set());
    // Subscribed-calendar layers hidden by the viewer, keyed by layerUser login.
    const [hiddenLayers, setHiddenLayers] = useState(new Set());
    const hiddenLayersRef = useRef(new Set());
    const [hasUncategorized, setHasUncategorized] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const searchTermRef = useRef('');
    // Filter Bar facets. These go to the server (unlike the search box and
    // the legend, which refine what is already loaded), so changing one
    // refetches the visible range.
    const [filterOptions, setFilterOptions] = useState({ tags: [], venues: [], organizers: [] });
    // The list view renders from state, not from allEventsRef. A ref does not
    // trigger a render, so the list only refreshed when some *other* state
    // happened to change — in practice setLoading(false). Two overlapping
    // fetches break that: the first flips loading to false, and the second's
    // setLoading(false) is not a change, so no render follows and the list
    // keeps showing the earlier results. Applying a filter then appeared to
    // do nothing, permanently, and only when a request was already in flight.
    const [listEvents, setListEvents] = useState([]);
    const [filters, setFilters] = useState({ tag: '', venue: '', organizer: '' });
    const filtersRef = useRef(filters);
    // Shared navigation date — synced across views so switching views preserves position
    const navigatedDateRef = useRef(
        initialMonth && /^\d{4}-\d{2}$/.test(initialMonth)
            ? new Date(...initialMonth.split('-').map(Number).map((v, i) => i === 1 ? v - 1 : v))
            : new Date()
    );
    // For list view navigation (independent of Toast UI)
    const [listDate, setListDate] = useState(() => listAnchor(initialMonth, listStart));

    // Fetch categories once on mount (only if legend is enabled)
    useEffect(() => {
        if (!showCategories) return;
        apiFetch({ path: '/webcal/v1/categories' })
            .then(data => setCategories(data))
            .catch(() => {});
    }, [showCategories]);

    // Filter Bar options. Venue and organizer are Starter+, so they are only
    // requested where they would be shown. A failed request leaves that facet
    // empty, which hides its control rather than breaking the calendar.
    useEffect(() => {
        if (!showFilters) return;
        const canFilterByPlace = window.webcalData?.canFilterByPlace !== false;
        const load = (path) => apiFetch({ path }).then(d => Array.isArray(d) ? d : []).catch(() => []);

        Promise.all([
            load('/webcal/v1/tags'),
            canFilterByPlace ? load('/webcal/v1/venues') : Promise.resolve([]),
            canFilterByPlace ? load('/webcal/v1/organizers') : Promise.resolve([]),
        ]).then(([tags, venues, organizers]) => {
            setFilterOptions({ tags, venues, organizers });
        });
    }, [showFilters]);

    /** Map a REST event to a Toast UI event object. */
    const mapEventForCalendar = useCallback((event) => {
        // Category color takes priority, then layer color, then default
        let color = event.category_color;
        if (!color && event.createdBy) {
            const layers = window.webcalApiSettings?.layers || [];
            const layer = layers.find(l => l.layerUser === event.createdBy);
            if (layer) {
                color = layer.color;
            }
        }
        color = color || '#0073aa';

        return {
            id: String(event.id) + ':' + event.start,
            calendarId: '1',
            title: event.title,
            start: event.start,
            end: event.end,
            body: event.description || '',
            raw: {
                eventId: event.id,
                eventUrl: event.url || '',
                attachments: event.attachments || [],
                isHoliday: event.isHoliday,
                rrule: event.rrule || '',
                createdBy: event.createdBy || '',
                featuredImageUrl: event.featured_image_url || '',
            },
            location: event.location || '',
            category: event.allDay ? 'allday' : 'time',
            ...popupDetails(event),
            isReadOnly: true,
            backgroundColor: color,
            borderColor: color,
            color: contrastTextColor(color),
        };
    }, []);

    /** Re-render the calendar with events filtered by hidden categories and search term.
     *  Uses clear()+createEvents() which is reliable across all Toast UI versions. */
    const renderFilteredEvents = useCallback((events, hidden, term) => {
        if (!calendarRef.current) return;
        const lc = (term || '').toLowerCase();
        const hiddenLayerSet = hiddenLayersRef.current;
        const filtered = events.filter(e => {
            // Show Holidays: month, week and day views drop them only when off.
            if (e.isHoliday && !holidaysShownIn(holidayMode, 'month')) return false;
            // Category and layer are independent axes: hide if either is off.
            if (hiddenByLegend(e, hidden)) return false;
            if (e.createdBy && hiddenLayerSet.has(e.createdBy)) return false;
            if (!lc) return true;
            return (e.title || '').toLowerCase().includes(lc)
                || (e.description || '').toLowerCase().includes(lc)
                || (e.location || '').toLowerCase().includes(lc);
        });
        calendarRef.current.clear();
        calendarRef.current.createEvents(filtered.map(mapEventForCalendar));
    }, [mapEventForCalendar, holidayMode]);

    const updateTitle = (calendarOrDate, viewName) => {
        if (viewName === 'list') {
            const d = calendarOrDate instanceof Date ? calendarOrDate : new Date();
            setTitle(continuous
                /* translators: %s: the date a continuous event list starts from. */
                ? sprintf(__('From %s', 'agenticdaisy-calendar'), new Intl.DateTimeFormat(undefined, { month: 'long', day: 'numeric', year: 'numeric' }).format(d))
                : listTitle(d, listStart));
            return;
        }
        const calendar = calendarOrDate;
        const date = calendar.getDate();
        const vn = calendar.getViewName();
        const options = { month: 'long', year: 'numeric' };
        if (vn === 'day') options.day = 'numeric';
        setTitle(new Intl.DateTimeFormat(undefined, options).format(date.toDate()));
    };

    const fetchEvents = useCallback((startISO, endISO, { append = false } = {}) => {
        const seq = ++fetchSeqRef.current;
        // An appended window extends the range the list covers (exports use it).
        currentRangeRef.current = append
            ? { start: currentRangeRef.current.start, end: endISO }
            : { start: startISO, end: endISO };
        let basePath = `/webcal/v1/events?start_date=${startISO}&end_date=${endISO}`;
        if (users) {
            basePath += `&users=${encodeURIComponent(users)}`;
        }
        if (category) {
            basePath += `&category=${encodeURIComponent(category)}`;
        }
        const active = filtersRef.current;
        if (active.tag) {
            basePath += `&tags=${encodeURIComponent(active.tag)}`;
        }
        if (active.venue) {
            basePath += `&venue=${encodeURIComponent(active.venue)}`;
        }
        if (active.organizer) {
            basePath += `&organizer=${encodeURIComponent(active.organizer)}`;
        }

        if (append) {
            setFeedStatus((prev) => ({ ...prev, loadingMore: true }));
        } else {
            setLoading(true);
        }
        const finishFeed = () => {
            loadingMoreRef.current = false;
            const { start, next } = feedRef.current;
            setFeedStatus({ hasMore: continuous && start !== null && feedHasMore(start, next), loadingMore: false });
        };

        // Fetch with parse:false to access pagination headers, then auto-fetch remaining pages.
        apiFetch({ path: basePath, parse: false }).then(async (response) => {
            const firstPage = await response.json();
            const totalPages = parseInt(response.headers.get('X-WP-TotalPages') || '1', 10);

            if (totalPages <= 1) {
                return firstPage;
            }

            // Fetch remaining pages in parallel
            const remaining = [];
            for (let p = 2; p <= totalPages; p++) {
                remaining.push(
                    apiFetch({ path: `${basePath}&page=${p}` })
                );
            }
            const pages = await Promise.all(remaining);
            return firstPage.concat(...pages);
        }).then((data) => {
            // A response from a superseded fetch describes a filter, range or
            // view the user has already moved on from.
            if (seq !== fetchSeqRef.current) {
                return;
            }
            const shown = append ? mergeFeedEvents(allEventsRef.current, data) : data;
            allEventsRef.current = shown;
            setListEvents(shown);
            setHasUncategorized(shown.some(e => eventCategoryIds(e).length === 0));
            if (calendarRef.current && currentView !== 'list') {
                renderFilteredEvents(shown, hiddenCategoriesRef.current, searchTermRef.current);
            }
            setLoading(false);
            finishFeed();
        }).catch(() => {
            if (seq !== fetchSeqRef.current) {
                return;
            }
            if (append) {
                // Keep what is shown; the Load more button stays to retry.
                loadingMoreRef.current = false;
                setFeedStatus((prev) => ({ ...prev, loadingMore: false }));
                return;
            }
            allEventsRef.current = [];
            setListEvents([]);
            setLoading(false);
            finishFeed();
        });
    }, [users, category, currentView, continuous, renderFilteredEvents]);

    const fetchEventsFromCalendar = useCallback((calendar) => {
        // Fetch by the calendar's *local* visible-day boundaries, not UTC
        // instants. getDateRangeEnd() returns 00:00 of the last visible day;
        // .toISOString() shifts that to the previous UTC day for east-of-UTC
        // timezones, so the server (which filters by calendar date) dropped
        // the final day of the range — e.g. week view showed no events for a
        // week whose only events fell on its last day. Send naive local
        // datetimes spanning the full first..last visible day instead.
        const localDayBound = (tzDate, endOfDay) => {
            const d = tzDate.toDate();
            const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            return `${ymd}T${endOfDay ? '23:59:59' : '00:00:00'}`;
        };
        const start = localDayBound(calendar.getDateRangeStart(), false);
        const end = localDayBound(calendar.getDateRangeEnd(), true);
        fetchEvents(start, end);
    }, [fetchEvents]);

    const fetchEventsForList = useCallback((date, { append = false } = {}) => {
        const { start, end } = listRangeParams(date, listStart);
        if (continuous) {
            if (!append) {
                feedRef.current.start = date;
                loadingMoreRef.current = false;
                if (listScrollRef.current) listScrollRef.current.scrollTop = 0;
            }
            feedRef.current.next = stepListAnchor(date, 'today', 1);
        }
        fetchEvents(start, end, { append });
    }, [fetchEvents, listStart, continuous]);

    /** Append the next 30 days to a continuous list, unless one is loading or the horizon is reached. */
    const loadMoreList = useCallback(() => {
        const { start, next } = feedRef.current;
        if (!continuous || loadingMoreRef.current || start === null || !feedHasMore(start, next)) {
            return;
        }
        loadingMoreRef.current = true;
        fetchEventsForList(next, { append: true });
    }, [continuous, fetchEventsForList]);

    /**
     * Apply Filter Bar facets and reload the visible range.
     *
     * The ref is written before the refetch because fetchEvents reads the
     * facets from it — going through state alone would send the previous
     * selection, so each change would lag one step behind the control.
     */
    const applyFilters = useCallback((next) => {
        filtersRef.current = next;
        setFilters(next);
        // A continuous list starts again from its first window.
        if (continuous && currentView === 'list' && feedRef.current.start) {
            fetchEventsForList(feedRef.current.start);
            return;
        }
        const { start, end } = currentRangeRef.current;
        if (start && end) {
            fetchEvents(start, end);
        }
    }, [fetchEvents, fetchEventsForList, continuous, currentView]);

    // Initialize Toast UI calendar for non-list views
    useEffect(() => {
        if (currentView === 'list') {
            // Sync list date from shared navigation position
            const syncDate = navigatedDateRef.current;
            setListDate(syncDate);
            updateTitle(syncDate, 'list');
            fetchEventsForList(syncDate);
            return;
        }

        if (!containerRef.current) return;

        // Number(), not just `|| 0`: wp_localize_script() casts every scalar
        // it passes to a string, so this arrives as "1" rather than 1. Toast
        // UI does arithmetic with it when laying out the day-name header, and
        // a string silently rotates that row out of step with the grid below
        // — on a Monday-start site, 1 August 2026 (a Saturday) rendered under
        // a column headed "Mon". The dates themselves were always right,
        // which is what made it look like a styling problem.
        const startDayOfWeek = Number( window.webcalApiSettings?.startOfWeek ) || 0;
        const calendar = new Calendar(containerRef.current, {
            defaultView: currentView,
            useDetailPopup: true,
            isReadOnly: true,
            week: { taskView: false, startDayOfWeek },
            // isAlways6Weeks defaults to true, which pads every month to a
            // 6-week grid — so a 5-week month (e.g. June 2026) shows an extra
            // trailing row belonging entirely to the next month. Render only
            // the weeks the month actually spans.
            month: { startDayOfWeek, isAlways6Weeks: false },
            // "+N more" below the day's events, not beside its date.
            theme: MONTH_MORE_THEME,
            usageStatistics: false,
            timezone: {
                zones: [
                    {
                        timezoneName: Intl.DateTimeFormat().resolvedOptions().timeZone,
                        displayLabel: 'Local',
                    },
                ],
            },
            template: {
                ...MONTH_MORE_TEMPLATES,
                time(event) {
                    const start = formatCalendarTime(event.start);
                    const repeat = event.raw?.rrule ? '<span title="Recurring" style="margin-right:2px">\u21BB</span>' : '';
                    return `<span>${start}</span> ${repeat}<span>${event.title}</span>`;
                },
                allday(event) {
                    const repeat = event.raw?.rrule ? '<span title="Recurring" style="margin-right:2px">\u21BB</span>' : '';
                    return `${repeat}<span>${event.title}</span>`;
                },
                timegridDisplayPrimaryTime({ time }) {
                    return formatCalendarTime(time);
                },
                timegridDisplayTime({ time }) {
                    return formatCalendarTime(time);
                },
                popupDetailDate(event) {
                    return formatPopupDetailDate(event);
                },
                popupDetailLocation({ location }) {
                    if (!location) return '';
                    const mapLink = buildMapLink({ location });
                    let html = location;
                    if (mapLink) {
                        html += `<div style="margin-top:4px">${mapLink}</div>`;
                    }
                    return html;
                },
            },
        });

        calendarRef.current = calendar;

        // Fix popup positioning for multi-calendar pages and themes that add
        // position: relative to content wrappers.
        //
        // Toast UI popups use position: absolute with document-absolute coordinates
        // (viewport getBoundingClientRect() + window.scrollY). This breaks when any
        // ancestor has position: relative/absolute/fixed, because CSS position:
        // absolute offsets become relative to that ancestor instead of the document.
        //
        // We detect displacement at runtime via getBoundingClientRect() and correct
        // the top/left values. We measure scroll position from
        // document.documentElement.getBoundingClientRect() instead of window.scrollY
        // because scrollY can be stale on iOS during momentum scrolling or address
        // bar collapse. A requestAnimationFrame re-check handles cases where iOS
        // WebKit processes layout asynchronously.
        const popupObservers = [];
        const popupRafs = [];
        const popupSlots = containerRef.current.querySelectorAll(
            '.toastui-calendar-see-more-popup-slot, '
            + '.toastui-calendar-event-detail-popup-slot, '
            + '.toastui-calendar-event-form-popup-slot'
        );

        popupSlots.forEach((slot) => {
            let lastTop = null;
            let lastLeft = null;

            const correctPopup = () => {
                const popup = slot.firstElementChild;
                if (!popup || !popup.style || !popup.style.top) {
                    lastTop = null;
                    lastLeft = null;
                    return;
                }

                const rawTop = parseFloat(popup.style.top);
                const rawLeft = parseFloat(popup.style.left) || 0;
                if (isNaN(rawTop)) return;

                // Guard: skip values we just set (prevents feedback loop)
                if (lastTop !== null
                    && Math.abs(rawTop - lastTop) < 1
                    && Math.abs(rawLeft - lastLeft) < 1) {
                    return;
                }

                // Measure scroll offset from the document element's rect instead of
                // window.scrollY/scrollX. getBoundingClientRect() is always current,
                // while scrollY can lag on iOS during momentum scroll or when the
                // Safari address bar collapses/expands.
                const docRect = document.documentElement.getBoundingClientRect();
                const scrollY = -docRect.top;
                const scrollX = -docRect.left;

                // Toast UI sets rawTop/rawLeft as document-absolute coordinates.
                // Intended viewport position = raw value minus scroll offset.
                const intendedY = rawTop - scrollY;
                const intendedX = rawLeft - scrollX;

                // Actual viewport position (displaced by positioned ancestors):
                const rect = popup.getBoundingClientRect();
                const deltaY = rect.top - intendedY;
                const deltaX = rect.left - intendedX;

                if (Math.abs(deltaY) > 2 || Math.abs(deltaX) > 2) {
                    lastTop = rawTop - deltaY;
                    lastLeft = rawLeft - deltaX;
                    popup.style.top = lastTop + 'px';
                    popup.style.left = lastLeft + 'px';
                } else {
                    lastTop = rawTop;
                    lastLeft = rawLeft;
                }

                // Clamp to right viewport edge so popups don't overflow off-screen
                const popupRect = popup.getBoundingClientRect();
                const rightOverflow = popupRect.right - window.innerWidth;
                if (rightOverflow > 0) {
                    const clampedLeft = parseFloat(popup.style.left) - rightOverflow - 8;
                    lastLeft = Math.max(0, clampedLeft);
                    popup.style.left = lastLeft + 'px';
                }
            };

            const observer = new MutationObserver(() => {
                correctPopup();
                // Re-check after browser completes layout — handles iOS WebKit
                // where layout may be processed asynchronously after DOM changes.
                const rafId = requestAnimationFrame(() => {
                    requestAnimationFrame(correctPopup);
                });
                popupRafs.push(rafId);
            });

            observer.observe(slot, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['style'],
            });
            popupObservers.push(observer);
        });

        // Inject footer (View Event Details, .ics download, share links) into
        // Toast UI's event detail popup.  Primary trigger is clickEvent which
        // gives us the event ID directly — no fragile title matching needed.
        // A MutationObserver on the popup slot provides a secondary trigger.
        //
        // Title-based matching fails when WordPress's wp_staticize_emoji
        // converts emoji to <img> tags: the popup's textContent loses the
        // emoji, so "🏀 Virginia…" !== " Virginia…".
        const detailPopupSlot = containerRef.current.querySelector('.toastui-calendar-event-detail-popup-slot');
        let lastClickedEventId = null;

        const injectPopupFooter = (popupEl) => {
            if (!popupEl) return;
            if (popupEl.querySelector('.webcal-popup-footer')) return;

            const detailSection = popupEl.querySelector('.toastui-calendar-section-detail');
            if (!detailSection) return;

            const events = allEventsRef.current || [];

            const titleEl = popupEl.querySelector('.toastui-calendar-template-popupDetailTitle');
            const matchedEvent = findPopupEvent(events, lastClickedEventId, titleEl?.textContent?.trim() || '');
            if (!matchedEvent) return;

            // The Online Meeting URL, under the location when there is one.
            const conferenceHtml = conferenceLinkHtml(matchedEvent);
            if (conferenceHtml) {
                const locationItem = detailSection.querySelector('.toastui-calendar-ic-location-b')
                    ?.closest('.toastui-calendar-detail-item');
                if (locationItem) {
                    locationItem.insertAdjacentHTML('afterend', conferenceHtml);
                } else {
                    detailSection.insertAdjacentHTML('afterbegin', conferenceHtml);
                }
            }

            // Categories, venue, organizer, custom fields and attachments,
            // under the description, as the event page shows them.
            const detailsHtml = eventDetailsHtml(matchedEvent, { attachments: true });
            if (detailsHtml) {
                detailSection.insertAdjacentHTML('beforeend', detailsHtml);
            }

            const eventId = matchedEvent.id;
            const eventUrl = matchedEvent.url;
            const root = window.webcalApiSettings?.root || '/wp-json/';
            const nonce = window.webcalApiSettings?.nonce || '';
            const icsUrl = `${root}webcal/v1/events/${eventId}/export?_wpnonce=${nonce}`;
            let footerHtml = '<div class="webcal-popup-footer" style="margin-top:8px;padding-top:8px;border-top:1px solid #eee">';
            if (matchedEvent.featured_image_url) {
                footerHtml += `<img src="${matchedEvent.featured_image_url}" alt="" style="max-width:100%;max-height:120px;border-radius:4px;margin-bottom:8px;display:block;object-fit:cover" />`;
            }
            if (eventUrl) {
                footerHtml += `<a href="${eventUrl}" style="color:#2271b1;text-decoration:underline;font-size:12px;font-weight:600;display:block;margin-bottom:6px">${__('View Event Details', 'agenticdaisy-calendar')} &rarr;</a>`;
            }
            // Only for those the REST API says may edit this event; the save
            // is checked again there.
            if (matchedEvent.can_edit && window.webcalApiSettings?.adminEventsUrl) {
                const editUrl = buildEditEventUrl(window.webcalApiSettings.adminEventsUrl, {
                    id: eventId,
                    occurrence: matchedEvent.rrule ? matchedEvent.start : '',
                    returnUrl: window.location.href,
                });
                footerHtml += `<a class="webcal-edit-event-link" href="${attr(editUrl)}" style="color:#2271b1;text-decoration:underline;font-size:12px;font-weight:600;display:inline-block;margin:0 12px 6px 0">${__('Edit', 'agenticdaisy-calendar')}</a>`;
            }
            if (canDuplicate(matchedEvent)) {
                const duplicateUrl = buildEditEventUrl(window.webcalApiSettings.adminEventsUrl, {
                    id: eventId,
                    occurrence: matchedEvent.rrule ? matchedEvent.start : '',
                    returnUrl: window.location.href,
                    duplicate: true,
                });
                footerHtml += `<a class="webcal-duplicate-event-link" href="${attr(duplicateUrl)}" style="color:#2271b1;text-decoration:underline;font-size:12px;font-weight:600;display:inline-block;margin:0 0 6px 0">${__('Duplicate', 'agenticdaisy-calendar')}</a>`;
            }
            footerHtml += `<a href="${icsUrl}" style="color:#2271b1;text-decoration:underline;font-size:12px;display:inline-flex;align-items:center;font-weight:500" title="${__('Download ICS', 'agenticdaisy-calendar')}">${downloadIconSvg}${__('Download .ics', 'agenticdaisy-calendar')}</a>`;
            footerHtml += `<div style="margin-top:6px"><span style="font-size:11px;color:#50575e;margin-right:6px;font-weight:500">${__('Add to:', 'agenticdaisy-calendar')}</span>${buildAddToCalendarLinks({ location: addToCalendarLocation(matchedEvent), title: matchedEvent.title, start: matchedEvent.start, end: matchedEvent.end, body: matchedEvent.description || '' })}</div>`;
            // Settings > Share Links in Popups; the event's page keeps them regardless.
            if (window.webcalApiSettings?.popupShareLinks !== 'no') {
                footerHtml += buildShareLinks({ raw: { eventUrl: matchedEvent.url }, title: matchedEvent.title });
            }
            footerHtml += '</div>';
            detailSection.insertAdjacentHTML('afterend', footerHtml);
        };

        // clickEvent fires synchronously during the click handler, before the
        // MutationObserver callback.  Stash the ID so both the observer and
        // the rAF fallback can use it for matching.
        // Toast UI draws the "+N more" popup too short for the day's events.
        calendar.on('clickMoreEventsBtn', onSeeMoreOpened);

        calendar.on('clickEvent', ({ event }) => {
            lastClickedEventId = event?.id ?? null;
            requestAnimationFrame(() => {
                const popup = detailPopupSlot?.querySelector('.toastui-calendar-popup-container');
                injectPopupFooter(popup);
            });
        });

        if (detailPopupSlot) {
            const detailObserver = new MutationObserver((mutations) => {
                for (const mutation of mutations) {
                    if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
                        for (const node of mutation.addedNodes) {
                            if (node.nodeType === 1 && node.classList.contains('toastui-calendar-popup-container')) {
                                injectPopupFooter(node);
                            }
                        }
                    }
                }
            });
            detailObserver.observe(detailPopupSlot, { childList: true });
            popupObservers.push(detailObserver);
        }

        // Sync calendar date from shared navigation position
        calendar.setDate(navigatedDateRef.current);

        updateTitle(calendar);
        fetchEventsFromCalendar(calendar);

        return () => {
            popupObservers.forEach(o => o.disconnect());
            popupRafs.forEach(id => cancelAnimationFrame(id));
            calendar.destroy();
            calendarRef.current = null;
        };
    }, [currentView]);

    /** Toggle a category on/off by re-rendering filtered events. */
    const toggleCategory = (catId) => {
        const next = new Set(hiddenCategories);
        if (next.has(catId)) {
            next.delete(catId);
        } else {
            next.add(catId);
        }
        setHiddenCategories(next);
        hiddenCategoriesRef.current = next;
        if (currentView !== 'list') {
            renderFilteredEvents(allEventsRef.current, next, searchTermRef.current);
        }
    };

    const showAllCategories = () => {
        const empty = new Set();
        setHiddenCategories(empty);
        hiddenCategoriesRef.current = empty;
        if (currentView !== 'list') {
            renderFilteredEvents(allEventsRef.current, empty, searchTermRef.current);
        }
    };

    const hideAllCategories = () => {
        const allIds = new Set([...categories.map(c => c.id), null]);
        setHiddenCategories(allIds);
        hiddenCategoriesRef.current = allIds;
        if (currentView !== 'list') {
            renderFilteredEvents(allEventsRef.current, allIds, searchTermRef.current);
        }
    };

    const showAllLayers = () => {
        const empty = new Set();
        setHiddenLayers(empty);
        hiddenLayersRef.current = empty;
        if (currentView !== 'list') {
            renderFilteredEvents(allEventsRef.current, hiddenCategoriesRef.current, searchTermRef.current);
        }
    };

    const hideAllLayers = () => {
        const layerList = window.webcalApiSettings?.layers || [];
        const allLayers = new Set(layerList.map(l => l.layerUser));
        setHiddenLayers(allLayers);
        hiddenLayersRef.current = allLayers;
        if (currentView !== 'list') {
            renderFilteredEvents(allEventsRef.current, hiddenCategoriesRef.current, searchTermRef.current);
        }
    };

    /** Toggle a subscribed-calendar layer on/off by re-rendering filtered events. */
    const toggleLayer = (layerUser) => {
        const next = new Set(hiddenLayersRef.current);
        if (next.has(layerUser)) {
            next.delete(layerUser);
        } else {
            next.add(layerUser);
        }
        setHiddenLayers(next);
        hiddenLayersRef.current = next;
        if (currentView !== 'list') {
            renderFilteredEvents(allEventsRef.current, hiddenCategoriesRef.current, searchTermRef.current);
        }
    };

    const filterEventsForList = useCallback((events, hidden, term) => {
        const lc = (term || '').toLowerCase();
        const hiddenLayerSet = hiddenLayersRef.current;
        return events.filter(e => {
            if (e.isHoliday && !holidaysShownIn(holidayMode, 'list')) return false;
            if (hiddenByLegend(e, hidden)) return false;
            if (e.createdBy && hiddenLayerSet.has(e.createdBy)) return false;
            if (!lc) return true;
            return (e.title || '').toLowerCase().includes(lc)
                || (e.description || '').toLowerCase().includes(lc)
                || (e.location || '').toLowerCase().includes(lc);
        });
    }, [holidayMode]);

    const handlePrev = useCallback(() => {
        if (currentView === 'list' && continuous) return;
        if (currentView === 'list') {
            const prev = stepListAnchor(listDate, listStart, -1);
            setListDate(prev);
            navigatedDateRef.current = prev;
            updateTitle(prev, 'list');
            fetchEventsForList(prev);
        } else {
            calendarRef.current.prev();
            navigatedDateRef.current = calendarRef.current.getDate().toDate();
            updateTitle(calendarRef.current);
            fetchEventsFromCalendar(calendarRef.current);
        }
    }, [currentView, listDate, listStart, continuous, fetchEventsForList, fetchEventsFromCalendar]);

    const handleNext = useCallback(() => {
        if (currentView === 'list' && continuous) return;
        if (currentView === 'list') {
            const next = stepListAnchor(listDate, listStart, 1);
            setListDate(next);
            navigatedDateRef.current = next;
            updateTitle(next, 'list');
            fetchEventsForList(next);
        } else {
            calendarRef.current.next();
            navigatedDateRef.current = calendarRef.current.getDate().toDate();
            updateTitle(calendarRef.current);
            fetchEventsFromCalendar(calendarRef.current);
        }
    }, [currentView, listDate, listStart, continuous, fetchEventsForList, fetchEventsFromCalendar]);

    const handleToday = useCallback(() => {
        if (currentView === 'list') {
            const today = new Date();
            setListDate(today);
            navigatedDateRef.current = today;
            updateTitle(today, 'list');
            fetchEventsForList(today);
        } else {
            calendarRef.current.today();
            navigatedDateRef.current = calendarRef.current.getDate().toDate();
            updateTitle(calendarRef.current);
            fetchEventsFromCalendar(calendarRef.current);
        }
    }, [currentView, fetchEventsForList, fetchEventsFromCalendar]);

    // Keyboard shortcuts: arrows navigate, T = today
    useEffect(() => {
        // No toolbar, no navigation: the shortcuts would change a calendar
        // whose visitor has no buttons to see or undo it with.
        if (!showToolbar) return undefined;
        const handleKeyDown = (e) => {
            const tag = document.activeElement?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
                || document.activeElement?.isContentEditable) {
                return;
            }
            switch (e.key) {
                case 'ArrowLeft':
                    e.preventDefault();
                    handlePrev();
                    break;
                case 'ArrowRight':
                    e.preventDefault();
                    handleNext();
                    break;
                case 't':
                case 'T':
                    e.preventDefault();
                    handleToday();
                    break;
            }
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [handlePrev, handleNext, handleToday, showToolbar]);

    const filteredListEvents = filterEventsForList(listEvents, hiddenCategories, searchTerm);

    const refreshAddEventHref = (e) => {
        e.currentTarget.href = buildAddEventUrl(window.webcalApiSettings.adminEventsUrl, {
            date: navigatedDateRef.current,
            returnUrl: window.location.href,
        });
    };

    const handleExport = (endpoint) => {
        const base = window.webcalApiSettings?.root || '/wp-json/';
        const nonce = window.webcalApiSettings?.nonce || '';
        const { start, end } = currentRangeRef.current;
        let url = `${base}webcal/v1/events/${endpoint}?_wpnonce=${nonce}`;
        if (start) url += `&start_date=${encodeURIComponent(start)}`;
        if (end) url += `&end_date=${encodeURIComponent(end)}`;
        if (users) url += `&users=${encodeURIComponent(users)}`;
        window.location.href = url;
    };

    return (
        <div className="webcal-frontend-container" ref={rootRef}>
            {showToolbar && (
                <div className="webcal-frontend-navbar" style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '15px' }}>
                    <button className="button" onClick={handleToday}>{__('Today', 'agenticdaisy-calendar')}</button>
                    {!(continuous && currentView === 'list') && (
                        <>
                            <button className="button" onClick={handlePrev}>&lt;</button>
                            <button className="button" onClick={handleNext}>&gt;</button>
                        </>
                    )}
                    <h2 className="webcal-frontend-title" style={{ margin: 0 }}>{title}</h2>
                    <div style={{ flexGrow: 1 }}></div>
                    <button
                        className="button webcal-export-button"
                        onClick={() => handleExport('export')}
                        title={__('Download visible events as .ics file', 'agenticdaisy-calendar')}
                        style={{ display: 'inline-flex', alignItems: 'center', fontSize: '13px' }}
                    >
                        <DownloadIcon />{__('Export .ics', 'agenticdaisy-calendar')}
                    </button>
                    {showPrint && (
                        <button
                            className="button webcal-print-button"
                            onClick={() => printCalendar(rootRef.current)}
                            title={__('Print calendar', 'agenticdaisy-calendar')}
                            style={{ display: 'inline-flex', alignItems: 'center', fontSize: '13px' }}
                        >
                            <PrintIcon />{__('Print', 'agenticdaisy-calendar')}
                        </button>
                    )}
                    {window.webcalApiSettings?.canEdit && (
                        <a
                            className="button button-primary webcal-add-event-button"
                            href={buildAddEventUrl(window.webcalApiSettings.adminEventsUrl, { returnUrl: window.location.href })}
                            // Pick up the day in view at the last moment, so the
                            // form opens on the week or month the editor is
                            // looking at. Mouse-down and focus both come before
                            // any click, middle-click or "open in new tab".
                            onMouseDown={refreshAddEventHref}
                            onFocus={refreshAddEventHref}
                            title={__('Add a new event', 'agenticdaisy-calendar')}
                            style={{ display: 'inline-flex', alignItems: 'center', fontSize: '13px', padding: '4px 12px', backgroundColor: '#2271b1', color: '#fff', borderRadius: '3px', textDecoration: 'none', border: '1px solid #2271b1', cursor: 'pointer' }}
                        >
                            <PlusIcon />{__('Add Event', 'agenticdaisy-calendar')}
                        </a>
                    )}
                    <input
                        type="text"
                        className="webcal-search-input"
                        placeholder={__('Search events...', 'agenticdaisy-calendar')}
                        value={searchTerm}
                        onChange={(e) => {
                            setSearchTerm(e.target.value);
                            searchTermRef.current = e.target.value;
                            if (currentView !== 'list') {
                                renderFilteredEvents(allEventsRef.current, hiddenCategoriesRef.current, e.target.value);
                            }
                        }}
                        style={{ padding: '4px 8px', fontSize: '13px', minWidth: '140px' }}
                    />
                    <select
                        value={currentView}
                        onChange={(e) => setCurrentView(e.target.value)}
                        className="webcal-view-selector"
                    >
                        <option value="month">{__('Month', 'agenticdaisy-calendar')}</option>
                        <option value="week">{__('Week', 'agenticdaisy-calendar')}</option>
                        <option value="day">{__('Day', 'agenticdaisy-calendar')}</option>
                        <option value="list">{__('List', 'agenticdaisy-calendar')}</option>
                    </select>
                </div>
            )}
            {showFilters && (
                <FilterBar
                    tags={filterOptions.tags}
                    venues={filterOptions.venues}
                    organizers={filterOptions.organizers}
                    value={filters}
                    onChange={applyFilters}
                    canFilterByPlace={window.webcalData?.canFilterByPlace !== false}
                />
            )}
            {/* One chosen category leaves nothing to toggle; several keep the
                legend, offering only those. */}
            {showCategories && categoryIds.length !== 1 && (
                <CategoryLegend
                    categories={categoryIds.length ? categories.filter(c => categoryIds.includes(c.id)) : categories}
                    hiddenCategories={hiddenCategories}
                    hasUncategorized={hasUncategorized}
                    hiddenLayers={hiddenLayers}
                    events={listEvents}
                    showLayers={showLayers}
                    showHolidayLayer={holidaysShownIn(holidayMode, currentView)}
                    onToggle={toggleCategory}
                    onToggleLayer={toggleLayer}
                    onShowAll={showAllCategories}
                    onHideAll={hideAllCategories}
                    onShowAllLayers={showAllLayers}
                    onHideAllLayers={hideAllLayers}
                />
            )}
            {currentView === 'list' ? (
                <div
                    ref={listScrollRef}
                    className={`webcal-agenda-scroll${listHeight ? ' webcal-agenda-scroll--limited' : ''}`}
                    style={listHeight ? { maxHeight: listHeight, overflowY: 'auto' } : undefined}
                    {...(listHeight ? { tabIndex: 0, role: 'region', 'aria-label': __('Events', 'agenticdaisy-calendar') } : {})}
                >
                    <AgendaView
                        events={filteredListEvents}
                        loading={loading}
                        showImages={showImages}
                        emptyText={continuous && feedStatus.hasMore ? '' : (continuous ? __('No upcoming events in the next 12 months.', 'agenticdaisy-calendar') : undefined)}
                        footer={continuous && (feedStatus.hasMore || filteredListEvents.length > 0) ? (
                            <FeedFooter
                                status={feedStatus}
                                onMore={loadMoreList}
                                scrollRootRef={listScrollRef}
                                endText={__('That is everything for the next 12 months.', 'agenticdaisy-calendar')}
                            />
                        ) : null}
                    />
                </div>
            ) : (
                <div className="webcal-frontend-calendar-wrapper">
                    <div ref={containerRef} style={{ height: `${calendarHeight(600, currentView)}px` }}></div>
                    {loading && (
                        <div className="webcal-frontend-loading">
                            <span className="webcal-frontend-loading__spinner"></span>
                            {__('Loading events...', 'agenticdaisy-calendar')}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

const Chevron = ({ expanded }) => (
    <svg
        className={`webcal-upcoming-event__chevron${expanded ? ' webcal-upcoming-event__chevron--expanded' : ''}`}
        viewBox="0 0 20 20"
        fill="currentColor"
        xmlns="http://www.w3.org/2000/svg"
    >
        <path d="M7.5 4.5l5.5 5.5-5.5 5.5" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

const EventAttachments = ({ attachments }) => {
    if (!attachments || attachments.length === 0) return null;
    return (
        <div className="webcal-upcoming-event__attachments">
            <div className="webcal-upcoming-event__attachments-label">{__('Attachments', 'agenticdaisy-calendar')}</div>
            {attachments.map((a, i) => {
                const isImage = /\.(jpe?g|png|gif|webp|svg)$/i.test(a.filename);
                return (
                    <div key={i}>
                        {isImage && (
                            <a href={a.url} target="_blank" rel="noopener noreferrer">
                                <img src={a.url} alt={a.filename} className="webcal-upcoming-event__attachment-thumb" />
                            </a>
                        )}
                        <a href={a.url} target="_blank" rel="noopener noreferrer" className="webcal-upcoming-event__attachment-link">
                            {a.filename}
                        </a>
                    </div>
                );
            })}
        </div>
    );
};

const UpcomingEventsList = ({ numberOfEvents, category, dateRange, showDate, showTime, showLocation, showDescription, layout, users, maxHeight: maxHeightProp, showImages = true, showHolidays = true }) => {
    const maxHeight = normalizeListHeight(maxHeightProp);
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [expandedId, setExpandedId] = useState(null);

    useEffect(() => {
        const now = new Date();
        const end = new Date(now);
        end.setDate(end.getDate() + parseInt(dateRange, 10));

        let path = `/webcal/v1/events?start_date=${now.toISOString()}&end_date=${end.toISOString()}`;
        if (users) {
            path += `&users=${encodeURIComponent(users)}`;
        }

        apiFetch({ path }).then((data) => {
            let filtered = data;
            const catIds = parseCategoryIds(category);
            filtered = filtered.filter(e => inCategories(catIds, e));
            // Before the count is taken, so hiding holidays does not shorten the list.
            if (!showHolidays) filtered = filtered.filter(e => !e.isHoliday);
            filtered.sort((a, b) => new Date(a.start) - new Date(b.start));
            filtered = filtered.slice(0, numberOfEvents);
            setEvents(filtered);
            setLoading(false);
        }).catch(() => {
            setLoading(false);
        });
    }, [numberOfEvents, category, dateRange, showHolidays]);

    if (loading) {
        return <div className="webcal-upcoming-events-loading">{__('Loading events...', 'agenticdaisy-calendar')}</div>;
    }

    if (events.length === 0) {
        return <div className="webcal-upcoming-events-empty">{__('No upcoming events.', 'agenticdaisy-calendar')}</div>;
    }

    const isCompact = layout === 'compact';
    const thumbs = showImages && events.some(e => e.featured_image_thumb_url);

    const toggleExpand = (eventKey) => {
        setExpandedId(prev => prev === eventKey ? null : eventKey);
    };

    return (
        <ul
            className={`webcal-upcoming-events ${isCompact ? 'webcal-upcoming-events--compact' : ''}${maxHeight ? ' webcal-upcoming-events--limited' : ''}`}
            style={maxHeight ? { maxHeight } : undefined}
            {...(maxHeight ? { tabIndex: 0, 'aria-label': __('Upcoming events', 'agenticdaisy-calendar') } : {})}
        >
            {events.map((event) => {
                const eventKey = `${event.id}-${event.start}`;
                const isExpanded = expandedId === eventKey;

                return (
                    <li key={eventKey} className="webcal-upcoming-event">
                        <div className="webcal-upcoming-event__header" onClick={() => toggleExpand(eventKey)}>
                            {thumbs && <EventThumb event={event} reserve />}
                            <div className="webcal-upcoming-event__header-content">
                                <div className="webcal-upcoming-event__title">{event.title}</div>
                                <div>
                                    {showDate && (
                                        <span className="webcal-upcoming-event__date">{formatDateShort(event.start)}</span>
                                    )}
                                    {showTime && !event.allDay && (
                                        <span className="webcal-upcoming-event__time">{formatTime(event.start, event.allDay)}</span>
                                    )}
                                    {showTime && event.allDay && (
                                        <span className="webcal-upcoming-event__time">{__('All day', 'agenticdaisy-calendar')}</span>
                                    )}
                                    {showLocation && event.location && (
                                        <span className="webcal-upcoming-event__location">{event.location}</span>
                                    )}
                                </div>
                            </div>
                            <Chevron expanded={isExpanded} />
                        </div>
                        <div className={`webcal-upcoming-event__details${isExpanded ? ' webcal-upcoming-event__details--open' : ''}`}>
                            <div className="webcal-upcoming-event__details-inner">
                                {/* With thumbnails on, the header already shows it. */}
                                {event.featured_image_url && !showImages && (
                                    <img
                                        src={event.featured_image_url}
                                        alt={event.title}
                                        className="webcal-upcoming-event__featured-image"
                                    />
                                )}
                                {event.description && (
                                    event.description_format === 'html'
                                        ? <div className="webcal-upcoming-event__description"
                                               dangerouslySetInnerHTML={{ __html: event.description }} />
                                        : <p className="webcal-upcoming-event__description">{event.description}</p>
                                )}
                                {event.location && window.webcalApiSettings?.mapProvider !== 'none' && (
                                    <div className="webcal-upcoming-event__map-link">
                                        {window.webcalApiSettings?.mapProvider === 'google' && window.webcalApiSettings?.googleMapsApiKey ? (
                                            <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`} target="_blank" rel="noopener noreferrer">
                                                {__('View on Google Maps', 'agenticdaisy-calendar')} &#x2197;
                                            </a>
                                        ) : (
                                            <a href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(event.location)}`} target="_blank" rel="noopener noreferrer">
                                                {__('View on OpenStreetMap', 'agenticdaisy-calendar')} &#x2197;
                                            </a>
                                        )}
                                    </div>
                                )}
                                <ConferenceLink event={event} />
                                <EventDetails event={event} />
                                <EventAttachments attachments={event.attachments} />
                                {event.url && (
                                    <div className="webcal-upcoming-event__event-link">
                                        <a href={event.url}>
                                            {__('View Event Details', 'agenticdaisy-calendar')} &rarr;
                                        </a>
                                    </div>
                                )}
                                <EditEventLink event={event} className="webcal-upcoming-event__event-link" />
                            </div>
                        </div>
                    </li>
                );
            })}
        </ul>
    );
};

/**
 * Initialize a single calendar container element.
 * Marks elements with data-wc-init to prevent double-initialization.
 */
const initCalendarElement = (el) => {
    if (el.dataset.wcInit === '1') return;
    el.dataset.wcInit = '1';

    const data = window.webcalData || {};
    const view = el.dataset.view || data.view || 'month';
    const category = el.dataset.category || data.category || '';
    const initialMonth = el.dataset.initialMonth || '';
    const listStart = el.dataset.listStart || data.listStart || 'month';
    const listMode = el.dataset.listMode || data.listMode || 'pages';
    const listHeight = el.dataset.listHeight || data.listHeight || '';
    const users = el.dataset.users || data.users || '';
    const showCategories = el.dataset.showCategories !== 'false'
        && data.showCategories !== 'false'
        && data.showCategories !== false;
    const showFilters = el.dataset.showFilters !== 'false'
        && data.showFilters !== 'false'
        && data.showFilters !== false;
    const showToolbar = el.dataset.showToolbar !== 'false'
        && data.showToolbar !== 'false'
        && data.showToolbar !== false;
    const showPrint = el.dataset.showPrint !== 'false'
        && data.showPrint !== 'false'
        && data.showPrint !== false;
    const showImages = el.dataset.showImages !== 'false';
    const showLayers = el.dataset.showLayers !== 'false';
    const showHolidays = el.dataset.showHolidays || 'true';

    render(
        <FrontendApp
            view={view}
            category={category}
            user={data.user}
            initialMonth={initialMonth}
            listStart={listStart}
            listMode={listMode}
            listHeight={listHeight}
            users={users}
            showCategories={showCategories}
            showFilters={showFilters}
            showToolbar={showToolbar}
            showPrint={showPrint}
            showImages={showImages}
            showLayers={showLayers}
            showHolidays={showHolidays}
        />,
        el
    );
};

/**
 * Initialize a single upcoming-events container element.
 * Marks elements with data-wc-init to prevent double-initialization.
 */
const initUpcomingElement = (el) => {
    if (el.dataset.wcInit === '1') return;
    el.dataset.wcInit = '1';

    render(
        <UpcomingEventsList
            numberOfEvents={parseInt(el.dataset.numEvents, 10) || 5}
            category={el.dataset.category || ''}
            dateRange={el.dataset.dateRange || '30'}
            showDate={el.dataset.showDate !== 'false'}
            showTime={el.dataset.showTime !== 'false'}
            showLocation={el.dataset.showLocation === 'true'}
            showDescription={el.dataset.showDescription === 'true'}
            layout={el.dataset.layout || 'list'}
            users={el.dataset.users || ''}
            maxHeight={el.dataset.maxHeight || ''}
            showImages={el.dataset.showImages !== 'false'}
            showHolidays={el.dataset.showHolidays !== 'false'}
        />,
        el
    );
};

document.addEventListener('DOMContentLoaded', () => {
    // Guard against double-initialization when the script is loaded via
    // multiple block viewScript handles pointing at the same file.
    if (window.__webcalFrontendInit) return;
    window.__webcalFrontendInit = true;

    document.querySelectorAll('.webcalendar-frontend-root').forEach(initCalendarElement);
    document.querySelectorAll('.webcalendar-upcoming-events-root').forEach(initUpcomingElement);

    // SubmitEventForm (.webcalendar-submit-root) is rendered by the
    // premium-submit-event bundle — stripped from the free build.

    // Elementor editor: when widgets are rendered dynamically in the preview
    // iframe, DOMContentLoaded has already fired. Hook into Elementor's
    // element-ready system to initialize widgets on demand.
    if (window.elementorFrontend && window.elementorFrontend.hooks) {
        window.elementorFrontend.hooks.addAction(
            'frontend/element_ready/webcalendar-calendar.default',
            ($element) => {
                const el = $element[0]?.querySelector('.webcalendar-frontend-root')
                    || $element[0];
                if (el && el.classList.contains('webcalendar-frontend-root')) {
                    el.removeAttribute('data-wc-init');
                    initCalendarElement(el);
                }
            }
        );

        window.elementorFrontend.hooks.addAction(
            'frontend/element_ready/webcalendar-upcoming-events.default',
            ($element) => {
                const el = $element[0]?.querySelector('.webcalendar-upcoming-events-root')
                    || $element[0];
                if (el && el.classList.contains('webcalendar-upcoming-events-root')) {
                    el.removeAttribute('data-wc-init');
                    initUpcomingElement(el);
                }
            }
        );
    }
});
