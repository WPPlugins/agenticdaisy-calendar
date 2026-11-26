import { render, useState, useEffect, useRef, useMemo } from '@wordpress/element';
import Calendar from '@toast-ui/react-calendar';
import '@toast-ui/calendar/dist/toastui-calendar.min.css';
import './Admin/admin-calendar.css';
import EventForm, { toLocalISO, roundedLocalNow } from './Admin/components/EventForm';
import CategoryManager from './Admin/components/CategoryManager';
import PlaceManager from './Admin/components/PlaceManager';
import ExtraFieldsManager from './Admin/components/ExtraFieldsManager';
import HolidayManager from './Admin/components/HolidayManager';
import SharedCalendarManager from './Admin/components/SharedCalendarManager';
import LayerManager from './Admin/components/LayerManager';
import EditTypeDialog from './Admin/components/EditTypeDialog';
import DuplicateDialog from './Admin/components/DuplicateDialog';
import apiFetch from '@wordpress/api-fetch';
import { buildShareLinks } from './shareLinks';
import { popupDetails } from './popupDetails';
import { addToCalendarLocation, conferenceLinkHtml } from './conferenceLink';
import { eventDetailsHtml, hasEventDetails } from './eventDetails';
import { formatPopupDetailDate } from './popupDate';
import { readAddEventRequest, readEditEventRequest, atOccurrence, ADD_EVENT_PARAMS, EDIT_EVENT_PARAMS } from './addEventLink';

const isHour12 = () => window.webcalApiSettings?.timeFormat !== '24';

// Return '#fff' or '#000' for readable text on the given background hex color.
const contrastTextColor = (hex) => {
    if (!hex || hex[0] !== '#') return '#fff';
    const c = hex.length === 4
        ? [parseInt(hex[1] + hex[1], 16), parseInt(hex[2] + hex[2], 16), parseInt(hex[3] + hex[3], 16)]
        : [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
    // WCAG relative luminance
    const luminance = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
    return luminance > 0.5 ? '#000' : '#fff';
};

const DownloadIcon = ({ size = 16 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ verticalAlign: 'text-bottom', marginRight: '4px' }}>
        <path d="M12 3v12m0 0l-4-4m4 4l4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

const downloadIconSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style="vertical-align:text-bottom;margin-right:4px"><path d="M12 3v12m0 0l-4-4m4 4l4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const toGCalDate = (dateStr) => {
    const d = new Date(dateStr);
    return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
};

const buildAddToCalendarLinks = (event) => {
    const title = encodeURIComponent(event.title || '');
    const startDate = event.start;
    const endDate = event.end || event.start;
    const description = encodeURIComponent((event.body || '').trim());
    const location = encodeURIComponent(event.location || '');

    const gStart = toGCalDate(startDate);
    const gEnd = toGCalDate(endDate);

    const googleUrl = `https://www.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${gStart}/${gEnd}&details=${description}&location=${location}`;

    const outlookStart = new Date(startDate).toISOString();
    const outlookEnd = new Date(endDate).toISOString();
    const outlookUrl = `https://outlook.live.com/calendar/0/action/compose?subject=${title}&startdt=${outlookStart}&enddt=${outlookEnd}&body=${description}&location=${location}`;

    const yahooSt = toGCalDate(startDate);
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

import { registerBlockType } from '@wordpress/blocks';
import { useBlockProps, InspectorControls } from '@wordpress/block-editor';
import { PanelBody, SelectControl, RangeControl, ToggleControl, TextControl, FormTokenField, CheckboxControl, BaseControl } from '@wordpress/components';
import { parseCategoryIds, toggleCategoryId, inCategories } from './categoryList';
import { normalizeListHeight } from './listFeed';
import { calendarHeight, onSeeMoreOpened, MONTH_MORE_THEME, MONTH_MORE_TEMPLATES } from './monthMore';

/**
 * Pick any number of categories; none ticked shows every category. The
 * value is the blocks' comma-separated `category` attribute, so a block
 * saved with one id from the old dropdown reads as that one box ticked.
 */
const CategoryChecklist = ({ categories, value, onChange }) => {
    const selected = parseCategoryIds(value);
    return (
        <BaseControl
            label={__('Categories', 'agenticdaisy-calendar')}
            help={__('Leave all unticked to show every category.', 'agenticdaisy-calendar')}
            __nextHasNoMarginBottom
        >
            {categories.length === 0 ? (
                <p>{__('No categories yet.', 'agenticdaisy-calendar')}</p>
            ) : categories.map((c) => (
                <CheckboxControl
                    key={c.id}
                    label={c.name}
                    checked={selected.includes(c.id)}
                    onChange={() => onChange(toggleCategoryId(value, c.id))}
                    __nextHasNoMarginBottom
                />
            ))}
        </BaseControl>
    );
};

/** The chosen categories' names, for the editor placeholder. */
const categoryNames = (categories, value) => parseCategoryIds(value)
    .map((id) => categories.find((c) => c.id === id)?.name || String(id))
    .join(', ');
import { __, sprintf } from '@wordpress/i18n';
import metadata from '../blocks/calendar/block.json';
import upcomingMetadata from '../blocks/upcoming-events/block.json';
// The submit-event block (frontend_submission) is registered by the
// premium-submit-block entry — stripped from the free build.

const CalendarBlockEdit = ({ attributes, setAttributes }) => {
    const [categories, setCategories] = useState([]);
    const [availableUsers, setAvailableUsers] = useState([]);

    useEffect(() => {
        apiFetch({ path: '/webcal/v1/categories' })
            .then((data) => setCategories(data))
            .catch(() => {});
        apiFetch({ path: '/webcal/v1/users' })
            .then((data) => setAvailableUsers([
                { login: 'current_user', display_name: __('Current User (dynamic)', 'agenticdaisy-calendar') },
                ...data,
            ]))
            .catch(() => {});
    }, []);


    const formatMonthLabel = (val) => {
        if (!val) return __('Current month', 'agenticdaisy-calendar');
        const [y, m] = val.split('-');
        const d = new Date(parseInt(y, 10), parseInt(m, 10) - 1);
        return d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    };

    return (
        <div {...useBlockProps()}>
            <InspectorControls>
                <PanelBody title={__('Calendar Settings', 'agenticdaisy-calendar')}>
                    <SelectControl
                        label={__('Default View', 'agenticdaisy-calendar')}
                        value={attributes.view}
                        options={[
                            { label: __('Month', 'agenticdaisy-calendar'), value: 'month' },
                            { label: __('Week', 'agenticdaisy-calendar'), value: 'week' },
                            { label: __('Day', 'agenticdaisy-calendar'), value: 'day' },
                            { label: __('List', 'agenticdaisy-calendar'), value: 'list' },
                        ]}
                        onChange={(view) => setAttributes({ view })}
                    />
                    <SelectControl
                        label={__('List View Loads', 'agenticdaisy-calendar')}
                        help={__('"Continuously" starts today and keeps loading events as visitors scroll, for up to a year.', 'agenticdaisy-calendar')}
                        value={attributes.listMode || 'pages'}
                        options={[
                            { label: __('One page at a time', 'agenticdaisy-calendar'), value: 'pages' },
                            { label: __('Continuously as you scroll', 'agenticdaisy-calendar'), value: 'continuous' },
                        ]}
                        onChange={(listMode) => setAttributes({ listMode })}
                    />
                    <TextControl
                        label={__('List Height', 'agenticdaisy-calendar')}
                        help={attributes.listHeight && !normalizeListHeight(attributes.listHeight)
                            ? __('Use a number with px, em, rem or vh, e.g. 500px. This value is ignored.', 'agenticdaisy-calendar')
                            : __('Limit the List view to this height, with a scrollbar (e.g. 500px). Leave empty for no limit.', 'agenticdaisy-calendar')}
                        value={attributes.listHeight || ''}
                        onChange={(listHeight) => setAttributes({ listHeight })}
                        placeholder="500px"
                    />
                    {attributes.listMode !== 'continuous' && (
                    <SelectControl
                        label={__('List View Starts', 'agenticdaisy-calendar')}
                        help={__('Where the List view begins. "Today" shows the next 30 days and pages forward from there.', 'agenticdaisy-calendar')}
                        value={attributes.listStart || 'month'}
                        options={[
                            { label: __('On the 1st of the month', 'agenticdaisy-calendar'), value: 'month' },
                            { label: __('Today', 'agenticdaisy-calendar'), value: 'today' },
                        ]}
                        onChange={(listStart) => setAttributes({ listStart })}
                    />
                    )}
                    <CategoryChecklist
                        categories={categories}
                        value={attributes.category}
                        onChange={(val) => setAttributes({ category: val })}
                    />
                    <TextControl
                        label={__('Initial Month', 'agenticdaisy-calendar')}
                        help={__('YYYY-MM format (e.g. 2026-03). Leave empty for current month.', 'agenticdaisy-calendar')}
                        value={attributes.initialMonth}
                        onChange={(val) => setAttributes({ initialMonth: val })}
                        placeholder="YYYY-MM"
                    />
                    <FormTokenField
                        label={__('Filter by Users', 'agenticdaisy-calendar')}
                        value={attributes.users ? attributes.users.split(',').filter(Boolean) : []}
                        suggestions={availableUsers.map(u => u.login)}
                        onChange={(tokens) => setAttributes({ users: tokens.join(',') })}
                        __experimentalExpandOnFocus={true}
                    />
                    <ToggleControl
                        label={__('Show Category Filter', 'agenticdaisy-calendar')}
                        help={__('Display category checkboxes so visitors can toggle event visibility.', 'agenticdaisy-calendar')}
                        checked={attributes.showCategories}
                        onChange={(val) => setAttributes({ showCategories: val })}
                    />
                    <ToggleControl
                        label={__('Show Filter Bar', 'agenticdaisy-calendar')}
                        help={__('Let visitors filter by tag, and by venue and organizer where available.', 'agenticdaisy-calendar')}
                        checked={attributes.showFilters !== false}
                        onChange={(val) => setAttributes({ showFilters: val })}
                    />
                    <ToggleControl
                        label={__('Show Toolbar', 'agenticdaisy-calendar')}
                        help={attributes.showToolbar === false
                            ? __('Hidden: visitors cannot page, search or switch views. Best with List view loading continuously.', 'agenticdaisy-calendar')
                            : __('The Today and paging buttons, title, search, view switcher, export and print above the calendar.', 'agenticdaisy-calendar')}
                        checked={attributes.showToolbar !== false}
                        onChange={(val) => setAttributes({ showToolbar: val })}
                    />
                    <ToggleControl
                        label={__('Show Layers Filter', 'agenticdaisy-calendar')}
                        help={__('The Layers drop-down beside Categories, for turning shared calendars and holidays on and off.', 'agenticdaisy-calendar')}
                        checked={attributes.showLayers !== false}
                        onChange={(val) => setAttributes({ showLayers: val })}
                    />
                    <SelectControl
                        label={__('Show Holidays', 'agenticdaisy-calendar')}
                        value={attributes.showHolidays || 'true'}
                        options={[
                            { label: __('In every view', 'agenticdaisy-calendar'), value: 'true' },
                            { label: __('Month, week and day views only', 'agenticdaisy-calendar'), value: 'calendar' },
                            { label: __('Nowhere', 'agenticdaisy-calendar'), value: 'false' },
                        ]}
                        onChange={(val) => setAttributes({ showHolidays: val })}
                    />
                    <ToggleControl
                        label={__('Show Event Images', 'agenticdaisy-calendar')}
                        help={__('A small picture of each event, from its Featured Image, beside it in List view.', 'agenticdaisy-calendar')}
                        checked={attributes.showImages !== false}
                        onChange={(val) => setAttributes({ showImages: val })}
                    />
                    {attributes.showToolbar !== false && (
                        <ToggleControl
                            label={__('Show Print Button', 'agenticdaisy-calendar')}
                            help={__('Print prints just the calendar, not the rest of the page.', 'agenticdaisy-calendar')}
                            checked={attributes.showPrint !== false}
                            onChange={(val) => setAttributes({ showPrint: val })}
                        />
                    )}
                </PanelBody>
            </InspectorControls>
            <div style={{
                background: '#fff',
                padding: '40px',
                textAlign: 'center',
                border: '2px solid #0073aa',
                borderRadius: '4px',
                boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
            }}>
                <div style={{ fontSize: '24px', marginBottom: '10px' }}>📅</div>
                <strong>{__('WebCalendar', 'agenticdaisy-calendar')}</strong>
                <div style={{ marginTop: '10px', color: '#666' }}>
                    {__('View: ', 'agenticdaisy-calendar')} {attributes.view.charAt(0).toUpperCase() + attributes.view.slice(1)}
                </div>
                {attributes.category && (
                    <div style={{ marginTop: '6px', color: '#666' }}>
                        {__('Categories: ', 'agenticdaisy-calendar')} {categoryNames(categories, attributes.category)}
                    </div>
                )}
                <div style={{ marginTop: '6px', color: '#666' }}>
                    {formatMonthLabel(attributes.initialMonth)}
                </div>
                <p style={{ fontSize: '12px', color: '#999', marginTop: '20px' }}>
                    {__('The interactive calendar will render on your live site.', 'agenticdaisy-calendar')}
                </p>
            </div>
        </div>
    );
};

registerBlockType(metadata.name, {
    edit: CalendarBlockEdit,
    save: ({ attributes }) => {
        const blockProps = useBlockProps.save();
        // Emitted only when off, so the default keeps producing the exact
        // markup blocks were saved with before this attribute existed.
        // Always writing it would change every stored block's serialized
        // HTML and invalidate every one of them on load.
        const filterAttr = attributes.showFilters === false
            ? { 'data-show-filters': 'false' }
            : {};
        // Same rule: only a non-default list start is written.
        const listStartAttr = attributes.listStart === 'today'
            ? { 'data-list-start': 'today' }
            : {};
        const toolbarAttr = attributes.showToolbar === false
            ? { 'data-show-toolbar': 'false' }
            : {};
        const printAttr = attributes.showPrint === false
            ? { 'data-show-print': 'false' }
            : {};
        const imagesAttr = attributes.showImages === false
            ? { 'data-show-images': 'false' }
            : {};
        const layersAttr = attributes.showLayers === false
            ? { 'data-show-layers': 'false' }
            : {};
        const holidaysAttr = ['calendar', 'false'].includes(attributes.showHolidays)
            ? { 'data-show-holidays': attributes.showHolidays }
            : {};
        const listModeAttr = attributes.listMode === 'continuous'
            ? { 'data-list-mode': 'continuous' }
            : {};
        const listHeight = normalizeListHeight(attributes.listHeight);
        const listHeightAttr = listHeight ? { 'data-list-height': listHeight } : {};
        return (
            <div
                {...blockProps}
                className={`webcalendar-frontend-root ${blockProps.className || ''}`}
                data-view={attributes.view}
                data-category={attributes.category}
                data-initial-month={attributes.initialMonth}
                data-users={attributes.users}
                data-show-categories={attributes.showCategories !== false ? 'true' : 'false'}
                {...filterAttr}
                {...toolbarAttr}
                {...printAttr}
                {...imagesAttr}
                {...layersAttr}
                {...holidaysAttr}
                {...listStartAttr}
                {...listModeAttr}
                {...listHeightAttr}
            >
            </div>
        );
    },
});

const EditorChevron = ({ expanded }) => (
    <svg
        width="20"
        height="20"
        viewBox="0 0 20 20"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{ flexShrink: 0, marginLeft: 8, color: '#646970', transition: 'transform 0.2s ease', transform: expanded ? 'rotate(90deg)' : 'none' }}
    >
        <path d="M7.5 4.5l5.5 5.5-5.5 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

const UpcomingEventsEdit = ({ attributes, setAttributes }) => {
    const [categories, setCategories] = useState([]);
    const [availableUsers, setAvailableUsers] = useState([]);
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [expandedId, setExpandedId] = useState(null);

    useEffect(() => {
        apiFetch({ path: '/webcal/v1/categories' })
            .then((data) => setCategories(data))
            .catch(() => {});
        apiFetch({ path: '/webcal/v1/users' })
            .then((data) => setAvailableUsers([
                { login: 'current_user', display_name: __('Current User (dynamic)', 'agenticdaisy-calendar') },
                ...data,
            ]))
            .catch(() => {});
    }, []);

    useEffect(() => {
        setLoading(true);
        const now = new Date();
        const end = new Date(now);
        end.setDate(end.getDate() + parseInt(attributes.dateRange, 10));

        apiFetch({
            path: `/webcal/v1/events?start_date=${now.toISOString()}&end_date=${end.toISOString()}`
        }).then((data) => {
            let filtered = data;
            const catIds = parseCategoryIds(attributes.category);
            filtered = filtered.filter(e => inCategories(catIds, e));
            filtered.sort((a, b) => new Date(a.start) - new Date(b.start));
            filtered = filtered.slice(0, attributes.numberOfEvents);
            setEvents(filtered);
            setLoading(false);
        }).catch(() => {
            setEvents([]);
            setLoading(false);
        });
    }, [attributes.numberOfEvents, attributes.category, attributes.dateRange]);


    const formatDate = (dateStr) => {
        const date = new Date(dateStr);
        return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    };

    const formatTime = (dateStr) => {
        const date = new Date(dateStr);
        const hour12 = window.webcalApiSettings?.timeFormat !== '24';
        return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12 });
    };

    const toggleExpand = (eventKey) => {
        setExpandedId(prev => prev === eventKey ? null : eventKey);
    };

    const renderPreview = () => {
        if (loading) {
            return <p style={{ color: '#666', fontStyle: 'italic' }}>{__('Loading events...', 'agenticdaisy-calendar')}</p>;
        }
        if (events.length === 0) {
            return <p style={{ color: '#666', fontStyle: 'italic' }}>{__('No upcoming events found.', 'agenticdaisy-calendar')}</p>;
        }
        return (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, textAlign: 'left' }}>
                {events.map((event) => {
                    const eventKey = `${event.id}-${event.start}`;
                    const isExpanded = expandedId === eventKey;
                    const attachments = event.attachments || [];

                    return (
                        <li key={eventKey} style={{ padding: '8px 0', borderBottom: '1px solid #eee' }}>
                            <div
                                onClick={() => toggleExpand(eventKey)}
                                style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', borderRadius: 4, padding: '2px 0' }}
                                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = '#f0f0f1'}
                                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                            >
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontWeight: 600 }}>{event.title}</div>
                                    <div style={{ fontSize: '13px', color: '#666' }}>
                                        {attributes.showDate && <span style={{ marginRight: '10px' }}>{formatDate(event.start)}</span>}
                                        {attributes.showTime && !event.allDay && <span style={{ marginRight: '10px' }}>{formatTime(event.start)}</span>}
                                        {attributes.showTime && event.allDay && <span style={{ marginRight: '10px' }}>{__('All day', 'agenticdaisy-calendar')}</span>}
                                        {attributes.showLocation && event.location && <span>{event.location}</span>}
                                    </div>
                                </div>
                                <EditorChevron expanded={isExpanded} />
                            </div>
                            <div style={{ overflow: 'hidden', maxHeight: isExpanded ? 500 : 0, transition: 'max-height 0.3s ease' }}>
                                <div style={{ padding: '8px 0 4px 0' }}>
                                    {event.description && (
                                        <div style={{ fontSize: '13px', color: '#888', marginTop: '4px' }}>{event.description}</div>
                                    )}
                                    {attachments.length > 0 && (
                                        <div style={{ marginTop: 8, borderTop: '1px solid #eee', paddingTop: 8 }}>
                                            <div style={{ fontSize: '12px', fontWeight: 600, marginBottom: 6 }}>{__('Attachments', 'agenticdaisy-calendar')}</div>
                                            {attachments.map((a, i) => {
                                                const isImage = /\.(jpe?g|png|gif|webp|svg)$/i.test(a.filename);
                                                return (
                                                    <div key={i}>
                                                        {isImage && (
                                                            <a href={a.url} target="_blank" rel="noopener noreferrer">
                                                                <img src={a.url} alt={a.filename} style={{ maxWidth: 200, maxHeight: 120, borderRadius: 4, display: 'block', margin: '6px 0' }} />
                                                            </a>
                                                        )}
                                                        <a href={a.url} target="_blank" rel="noopener noreferrer" style={{ display: 'block', fontSize: '12px', color: '#0073aa', textDecoration: 'none', margin: '4px 0' }}>
                                                            {a.filename}
                                                        </a>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </li>
                    );
                })}
            </ul>
        );
    };

    return (
        <div {...useBlockProps()}>
            <InspectorControls>
                <PanelBody title={__('Event Settings', 'agenticdaisy-calendar')}>
                    <RangeControl
                        label={__('Number of Events', 'agenticdaisy-calendar')}
                        value={attributes.numberOfEvents}
                        onChange={(val) => setAttributes({ numberOfEvents: val })}
                        min={1}
                        max={50}
                    />
                    <TextControl
                        label={__('Maximum Height', 'agenticdaisy-calendar')}
                        help={attributes.maxHeight && !normalizeListHeight(attributes.maxHeight)
                            ? __('Use a number with px, em, rem or vh, e.g. 400px. This value is ignored.', 'agenticdaisy-calendar')
                            : __('Limit the list to this height, with a scrollbar (e.g. 400px). Leave empty for no limit.', 'agenticdaisy-calendar')}
                        value={attributes.maxHeight || ''}
                        onChange={(maxHeight) => setAttributes({ maxHeight })}
                        placeholder="400px"
                    />
                    <SelectControl
                        label={__('Date Range', 'agenticdaisy-calendar')}
                        value={attributes.dateRange}
                        options={[
                            { label: __('Next 7 days', 'agenticdaisy-calendar'), value: '7' },
                            { label: __('Next 30 days', 'agenticdaisy-calendar'), value: '30' },
                            { label: __('Next 90 days', 'agenticdaisy-calendar'), value: '90' },
                            { label: __('Next 365 days', 'agenticdaisy-calendar'), value: '365' },
                        ]}
                        onChange={(val) => setAttributes({ dateRange: val })}
                    />
                    <CategoryChecklist
                        categories={categories}
                        value={attributes.category}
                        onChange={(val) => setAttributes({ category: val })}
                    />
                    <SelectControl
                        label={__('Layout', 'agenticdaisy-calendar')}
                        value={attributes.layout}
                        options={[
                            { label: __('List', 'agenticdaisy-calendar'), value: 'list' },
                            { label: __('Compact', 'agenticdaisy-calendar'), value: 'compact' },
                        ]}
                        onChange={(val) => setAttributes({ layout: val })}
                    />
                    <FormTokenField
                        label={__('Filter by Users', 'agenticdaisy-calendar')}
                        value={attributes.users ? attributes.users.split(',').filter(Boolean) : []}
                        suggestions={availableUsers.map(u => u.login)}
                        onChange={(tokens) => setAttributes({ users: tokens.join(',') })}
                        __experimentalExpandOnFocus={true}
                    />
                </PanelBody>
                <PanelBody title={__('Display Options', 'agenticdaisy-calendar')}>
                    <ToggleControl
                        label={__('Show Date', 'agenticdaisy-calendar')}
                        checked={attributes.showDate}
                        onChange={(val) => setAttributes({ showDate: val })}
                    />
                    <ToggleControl
                        label={__('Show Time', 'agenticdaisy-calendar')}
                        checked={attributes.showTime}
                        onChange={(val) => setAttributes({ showTime: val })}
                    />
                    <ToggleControl
                        label={__('Show Location', 'agenticdaisy-calendar')}
                        checked={attributes.showLocation}
                        onChange={(val) => setAttributes({ showLocation: val })}
                    />
                    <ToggleControl
                        label={__('Show Description', 'agenticdaisy-calendar')}
                        checked={attributes.showDescription}
                        onChange={(val) => setAttributes({ showDescription: val })}
                    />
                    <ToggleControl
                        label={__('Show Event Images', 'agenticdaisy-calendar')}
                        help={__('A small picture of each event, from its Featured Image, beside it.', 'agenticdaisy-calendar')}
                        checked={attributes.showImages !== false}
                        onChange={(val) => setAttributes({ showImages: val })}
                    />
                    <ToggleControl
                        label={__('Show Holidays', 'agenticdaisy-calendar')}
                        checked={attributes.showHolidays !== false}
                        onChange={(val) => setAttributes({ showHolidays: val })}
                    />
                </PanelBody>
            </InspectorControls>
            <div style={{
                background: '#fff',
                padding: '20px',
                border: '1px solid #ddd',
                borderRadius: '4px',
            }}>
                <div style={{ marginBottom: '12px', paddingBottom: '8px', borderBottom: '2px solid #0073aa' }}>
                    <strong>{__('Upcoming Events', 'agenticdaisy-calendar')}</strong>
                    <span style={{ marginLeft: '10px', fontSize: '12px', color: '#666' }}>
                        {__('Next', 'agenticdaisy-calendar')} {attributes.dateRange} {__('days', 'agenticdaisy-calendar')}
                    </span>
                </div>
                {renderPreview()}
            </div>
        </div>
    );
};

registerBlockType(upcomingMetadata.name, {
    edit: UpcomingEventsEdit,
    save: ({ attributes }) => {
        const blockProps = useBlockProps.save();
        // Written only when set, so blocks saved before this attribute keep
        // their exact stored markup and still validate.
        const maxHeight = normalizeListHeight(attributes.maxHeight);
        const maxHeightAttr = maxHeight ? { 'data-max-height': maxHeight } : {};
        const imagesAttr = attributes.showImages === false ? { 'data-show-images': 'false' } : {};
        const holidaysAttr = attributes.showHolidays === false ? { 'data-show-holidays': 'false' } : {};
        return (
            <div
                {...blockProps}
                className={`webcalendar-upcoming-events-root ${blockProps.className || ''}`}
                data-num-events={attributes.numberOfEvents}
                data-category={attributes.category}
                data-date-range={attributes.dateRange}
                data-show-date={attributes.showDate}
                data-show-time={attributes.showTime}
                data-show-location={attributes.showLocation}
                data-show-description={attributes.showDescription}
                data-layout={attributes.layout}
                data-users={attributes.users}
                {...maxHeightAttr}
                {...imagesAttr}
                {...holidaysAttr}
            >
            </div>
        );
    },
});

// The calendar an event falls back to when it has no category, or has one this
// user cannot see. '0' rather than a category id, so it can never collide with
// a real one.
const UNCATEGORIZED_CALENDAR_ID = '0';

const App = () => {
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
    // { eventId, occurrence } while the series-or-occurrence delete dialog is up.
    const [pendingDelete, setPendingDelete] = useState(null);
    // The event "Duplicate" was chosen for, while its dialog is open.
    const [duplicateSource, setDuplicateSource] = useState(null);
    const [duplicating, setDuplicating] = useState(false);
    const [selectedEvent, setSelectedEvent] = useState(null);
    const [pendingEventData, setPendingEventData] = useState(null);
    const [events, setEvents] = useState([]);
    const [saveError, setSaveError] = useState(null);
    const [categories, setCategories] = useState([]);
    const [selectedCalendar, setSelectedCalendar] = useState('');
    const [sharedCalendars, setSharedCalendars] = useState([]);
    const [title, setTitle] = useState('');
    const currentRange = useRef({ start: null, end: null });
    const calendarRef = useRef(null);

    // Set when the frontend "+ Add Event" button or an event's "Edit" link
    // sent the editor here: the form opens at once, and closing it sends them
    // back where they came from.
    const returnUrlRef = useRef(null);
    useEffect(() => {
        // Drop the request from the address bar, so a reload does not reopen it.
        const forget = (keys) => {
            const clean = new URL(window.location.href);
            keys.forEach((key) => clean.searchParams.delete(key));
            window.history.replaceState(window.history.state, '', clean.toString());
        };

        const edit = readEditEventRequest(window.location.search, window.location.origin);
        if (edit.id) {
            forget(EDIT_EVENT_PARAMS);
            // Fetched by id: the event need not be in the month on screen.
            // The REST API refuses an event this user may not see, and the
            // save is checked again, so a crafted link opens nothing more.
            apiFetch({ path: `/webcal/v1/events/${edit.id}` }).then((event) => {
                if (!event || !event.id) return;
                const data = edit.occurrence && event.rrule ? atOccurrence(event, edit.occurrence) : { ...event };
                // Copying needs only the create capability and read access,
                // which the duplicate endpoint checks; it is not an edit.
                if (edit.duplicate) {
                    returnUrlRef.current = edit.returnUrl;
                    setDuplicateSource(data);
                    return;
                }
                // Seeing an event is not leave to edit it; the save would be
                // refused, so do not open a form that cannot be saved.
                if (!event.can_edit) {
                    alert(__('You do not have permission to edit this event.', 'agenticdaisy-calendar'));
                    return;
                }
                returnUrlRef.current = edit.returnUrl;
                setSelectedEvent(data);
                if (data.rrule) {
                    setIsEditDialogOpen(true);
                } else {
                    setIsFormOpen(true);
                }
            }).catch(() => {
                alert(__('That event could not be opened for editing.', 'agenticdaisy-calendar'));
            });
            return;
        }

        const request = readAddEventRequest(window.location.search, window.location.origin);
        if (!request.open) return;
        returnUrlRef.current = request.returnUrl;
        forget(ADD_EVENT_PARAMS);
        setSelectedEvent({ start: request.start || roundedLocalNow(), duration: 60 });
        setIsFormOpen(true);
    }, []);

    // Returns true when it is navigating away, so the caller can stop there.
    const returnIfHandedOff = () => {
        const url = returnUrlRef.current;
        if (!url) return false;
        returnUrlRef.current = null;
        window.location.assign(url);
        return true;
    };

    // One Toast UI calendar per category, because that registry is the only
    // thing the detail popup reads for its name and color dot. Rebuilt when
    // the categories change; a category renamed or recolored in the admin is
    // then correct in the popup without a reload.
    const calendarRegistry = useMemo(
        () => [
            {
                id: UNCATEGORIZED_CALENDAR_ID,
                name: __('Default', 'agenticdaisy-calendar'),
                backgroundColor: '#0073aa',
                borderColor: '#0073aa',
                color: '#fff',
            },
            ...categories.map((category) => {
                const color = category.color || '#0073aa';
                return {
                    id: String(category.id),
                    name: category.name,
                    backgroundColor: color,
                    borderColor: color,
                    color: contrastTextColor(color),
                };
            }),
        ],
        [categories]
    );
    // See the Calendar props below: this is WordPress' start_of_week, coerced
    // because wp_localize_script() delivers it as a string.
    const startDayOfWeek = Number(window.webcalApiSettings?.startOfWeek) || 0;

    useEffect(() => {
        apiFetch({ path: '/webcal/v1/shared-calendars' })
            .then(setSharedCalendars)
            .catch(() => {});
    }, []);

    const fetchCategories = () => {
        apiFetch({ path: '/webcal/v1/categories' }).then((data) => {
            setCategories(data);
        });
    };

    // Load them. The call was dropped in 95a34c7 (Feb 2026) and the function
    // has been dead since, so `categories` stayed empty for the life of this
    // component: every event's category lookup missed, the grid fell back to
    // the layer or default color, and the detail popup had nothing but the
    // "Default" calendar to name. The edit modal fetches its own categories,
    // which is why it alone was right.
    useEffect(() => {
        fetchCategories();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const refetchEvents = () => {
        const { start, end } = currentRange.current;
        if (start && end) {
            fetchEvents(start, end);
        }
    };

    const fetchEvents = (start, end) => {
        if (!start || !end) return;
        currentRange.current = { start, end };
        let path = `/webcal/v1/events?start_date=${start}&end_date=${end}`;
        if (selectedCalendar) {
            path += `&users=${encodeURIComponent(selectedCalendar)}`;
        }
        apiFetch({ path }).then((data) => {
            const mappedEvents = data.map(event => {
                const category = categories.find(c => c.id === event.category_id);
                // Category color > layer color > default
                let color = category ? category.color : null;
                if (!color && event.createdBy) {
                    const layers = window.webcalApiSettings?.layers || [];
                    const layer = layers.find(l => l.layerUser === event.createdBy);
                    if (layer) color = layer.color;
                }
                color = color || '#0073aa';

                // Mark events read-only if user can't edit them
                const currentUser = window.webcalApiSettings?.currentUser || '';
                const canEditOthers = !!window.webcalApiSettings?.canEditOthers;
                const isOwner = event.createdBy === currentUser;
                const isReadOnly = !canEditOthers && !isOwner;

                // Categories, venue, organizer and custom fields, as the
                // public calendar's popup and the event page show them.
                const details = {
                    location: event.location || '',
                    // Toast UI's own row names the primary category; list
                    // them here only when there are more.
                    categories: (event.categories || []).length > 1 ? event.categories : [],
                    venue: event.venue || null,
                    organizer: event.organizer || null,
                    extra_fields: event.extra_fields || [],
                };

                return {
                    ...event,
                    id: String(event.id),
                    // Toast UI renders the detail popup's calendar name and
                    // color dot from the `calendars` registry below, matched
                    // on this id — it does not read the event. Pinning every
                    // event to one entry is why Quick View said "Default" for
                    // a categorized event while the grid block, the edit modal
                    // and the REST response were all correct. Fall back only
                    // when the category is not one this user can see, so the
                    // id always names a registered calendar.
                    calendarId: category ? String(category.id) : UNCATEGORIZED_CALENDAR_ID,
                    // Toast UI draws the popup's body only when there is one, and
                    // the body is where the Online Meeting URL goes: a blank one
                    // for an event with a link but no description.
                    body: event.description
                        || (event.conference_url || event.featured_image_url || hasEventDetails(details) ? ' ' : ''),
                    isReadOnly,
                    raw: {
                        eventId: event.id,
                        eventUrl: event.url || '',
                        attachments: event.attachments || [],
                        isHoliday: event.isHoliday,
                        rrule: event.rrule || '',
                        createdBy: event.createdBy || '',
                        conferenceUrl: event.conference_url || '',
                        conferenceLabel: event.conference_label || '',
                        featuredImageUrl: event.featured_image_url || '',
                        details,
                    },
                    category: event.allDay ? 'allday' : 'time',
                    ...popupDetails(event),
                    backgroundColor: color,
                    borderColor: color,
                    color: contrastTextColor(color),
                };
            });
            setEvents(mappedEvents);
        });
    };

    const updateTitle = () => {
        if (!calendarRef.current) return;
        const inst = calendarRef.current.getInstance();
        if (!inst) return;
        const date = inst.getDate();
        const vn = inst.getViewName();
        const options = { month: 'long', year: 'numeric' };
        if (vn === 'day') options.day = 'numeric';
        setTitle(new Intl.DateTimeFormat(undefined, options).format(date.toDate()));
    };

    const fetchEventsFromCalendar = () => {
        if (!calendarRef.current) return;
        const inst = calendarRef.current.getInstance();
        if (!inst) return;
        // Fetch by the calendar's *local* visible-day boundaries, not UTC
        // instants. getDateRangeEnd() returns 00:00 of the last visible day;
        // .toISOString() shifts that to the previous UTC day for east-of-UTC
        // timezones, so the server (which filters by calendar date) dropped
        // the final day of the range (e.g. week view hid events on the week's
        // last day). Send naive local datetimes spanning the full range.
        const localDayBound = (tzDate, endOfDay) => {
            const d = tzDate.toDate();
            const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            return `${ymd}T${endOfDay ? '23:59:59' : '00:00:00'}`;
        };
        const start = localDayBound(inst.getDateRangeStart(), false);
        const end = localDayBound(inst.getDateRangeEnd(), true);
        fetchEvents(start, end);
    };

    const handlePrev = () => {
        if (!calendarRef.current) return;
        calendarRef.current.getInstance().prev();
        updateTitle();
        fetchEventsFromCalendar();
    };

    const handleNext = () => {
        if (!calendarRef.current) return;
        calendarRef.current.getInstance().next();
        updateTitle();
        fetchEventsFromCalendar();
    };

    const handleToday = () => {
        if (!calendarRef.current) return;
        calendarRef.current.getInstance().today();
        updateTitle();
        fetchEventsFromCalendar();
    };

    // Fetch initial events and set title
    useEffect(() => {
        const now = new Date();
        // Fetch a wide range to cover initial views
        const start = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();
        const end = new Date(now.getFullYear(), now.getMonth() + 2, 0).toISOString();
        fetchEvents(start, end);
        // Set initial title after a tick so calendarRef is mounted
        setTimeout(() => updateTitle(), 0);
    }, [categories, selectedCalendar]);

    // Track the last date clicked in the grid so "Add Event" can default to it
    const selectedDateRef = useRef(null);

    const handleSelectDateTime = (info) => {
        selectedDateRef.current = toLocalISO(info.start.toDate());
    };

    // onSelectDateTime only fires on drag-select, not simple clicks in month view.
    // Use event delegation to capture clicks on day cells and extract the date.
    // The monthGridHeader template embeds data-date="YYYY-MM-DD" on each day span.
    // Because the events layer overlaps the grid cells, a click may land on an event
    // element rather than the grid cell itself, so we also check elementsFromPoint.
    useEffect(() => {
        const layout = document.querySelector('.toastui-calendar-layout');
        if (!layout) return;
        const handleDayCellClick = (e) => {
            // First try: find data-date in the click target's ancestors
            let dateEl = e.target.closest?.('[data-date]');
            // Fallback: look through all elements at the click point
            if (!dateEl) {
                const elements = document.elementsFromPoint(e.clientX, e.clientY);
                for (const el of elements) {
                    const found = el.closest?.('[data-date]');
                    if (found) { dateEl = found; break; }
                }
            }
            if (!dateEl) return;
            const dateStr = dateEl.getAttribute('data-date');
            if (!dateStr) return;
            // dateStr is "YYYY-MM-DD"; toLocalISO expects an ISO datetime string
            selectedDateRef.current = dateStr + 'T09:00:00';
        };
        layout.addEventListener('click', handleDayCellClick);
        return () => layout.removeEventListener('click', handleDayCellClick);
    });

    // Clamp popup position so it doesn't overflow the right edge of the viewport.
    // Toast UI positions detail/form popups using absolute left/top coordinates
    // but doesn't always account for the right viewport boundary (e.g. Thursday
    // events in week view). This observer watches the entire calendar container
    // for popup appearance and corrects the left value after render.
    useEffect(() => {
        const container = document.getElementById('webcalendar-admin-root');
        if (!container) return;

        let clamping = false;
        const clampPopups = () => {
            if (clamping) return;
            const popups = container.querySelectorAll('.toastui-calendar-popup-container');
            popups.forEach((popup) => {
                const rect = popup.getBoundingClientRect();
                const overflow = rect.right - window.innerWidth;
                if (overflow > 0) {
                    clamping = true;
                    const currentLeft = parseFloat(popup.style.left) || 0;
                    popup.style.left = Math.max(0, currentLeft - overflow - 8) + 'px';
                    requestAnimationFrame(() => { clamping = false; });
                }
            });
        };

        const observer = new MutationObserver(() => {
            requestAnimationFrame(clampPopups);
        });
        observer.observe(container, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['style'],
        });

        return () => observer.disconnect();
    }, []);

    const handleAddEvent = () => {
        setSelectedEvent({
            start: selectedDateRef.current || roundedLocalNow(),
            duration: 60
        });
        setIsFormOpen(true);
    };

    const openEditForm = (info) => {
        const event = info.event || info;
        if (!event || !event.id) return;

        // Close the detail popup since the edit form replaces it
        const popupSlot = document.querySelector('.toastui-calendar-event-detail-popup-slot');
        if (popupSlot) popupSlot.innerHTML = '';

        const eventId = String(event.id);
        const fullEvent = events.find(e => String(e.id) === eventId);

        // Create a plain object to avoid React issues with Proxy objects
        const eventData = fullEvent ? { ...fullEvent } : {
            id: event.id,
            title: event.title,
            start: typeof event.start?.toDate === 'function' ? event.start.toDate().toISOString() : event.start,
            end: event.end && typeof event.end?.toDate === 'function' ? event.end.toDate().toISOString() : event.end,
            allDay: event.isAllday,
        };

        setSelectedEvent(eventData);
        if (eventData.rrule) {
            setIsEditDialogOpen(true);
        } else {
            setIsFormOpen(true);
        }
    };

    const handleBeforeUpdateEvent = (info) => {
        // Toast UI fires beforeUpdateEvent for BOTH drag-drop and Edit button clicks.
        // For drag-drop, info.changes has time/date properties — apply directly via API.
        // For Edit button clicks, info.changes is empty or absent — open the edit form.
        const changes = info.changes || {};
        const hasDragChanges = changes.start || changes.end;

        if (hasDragChanges) {
            // Drag-drop: apply the time change directly
            const eventId = info.event?.id || info.id;
            if (!eventId) return;

            // Use toLocalISO (not .toISOString()) so times are sent as local time
            // without a UTC "Z" suffix — matching what the PHP backend expects.
            const toLocal = (v) => {
                if (!v) return undefined;
                const date = typeof v.toDate === 'function' ? v.toDate() : v instanceof Date ? v : null;
                if (date) return toLocalISO(date);
                return String(v);
            };
            const toDate = (v) => {
                if (!v) return null;
                if (typeof v.toDate === 'function') return v.toDate();
                if (v instanceof Date) return v;
                return new Date(v);
            };

            const newStartDate = toDate(changes.start);
            const newEndDate = toDate(changes.end);
            const newStart = newStartDate ? toLocalISO(newStartDate) : undefined;
            const newEnd = newEndDate ? toLocalISO(newEndDate) : undefined;

            // Optimistically update React state so the event stays visible.
            // Updating only Toast UI's internal state via inst.updateEvent() is not enough
            // because React re-renders pass the old events array back to Toast UI.
            setEvents(prev => prev.map(ev => {
                if (String(ev.id) !== String(eventId)) return ev;
                const updated = { ...ev };
                if (newStart) updated.start = newStart;
                if (newEnd) updated.end = newEnd;
                return updated;
            }));

            // The API accepts start + duration (in minutes), not end.
            // Resolve the effective start/end so we can calculate duration.
            const currentEvent = events.find(ev => String(ev.id) === String(eventId));
            const effectiveStart = newStartDate || (currentEvent ? new Date(currentEvent.start) : null);
            const effectiveEnd = newEndDate || (currentEvent ? new Date(currentEvent.end) : null);

            const updateData = { id: eventId, force: true };
            if (newStart) updateData.start = newStart;
            if (effectiveStart && effectiveEnd) {
                updateData.duration = Math.round((effectiveEnd - effectiveStart) / 60000);
            }

            apiFetch({
                path: `/webcal/v1/events/${eventId}`,
                method: 'PUT',
                data: updateData,
            }).then(() => {
                refetchEvents();
            }).catch((error) => {
                alert(__('Error updating event: ', 'agenticdaisy-calendar') + error.message);
                refetchEvents(); // Revert visual change
            });
        } else {
            // Edit button click: open the edit form
            openEditForm(info);
        }
    };

    const closeDetailPopup = () => {
        const popupSlot = document.querySelector('.toastui-calendar-event-detail-popup-slot');
        if (popupSlot) popupSlot.innerHTML = '';
    };

    const handleBeforeDeleteEvent = (info) => {
        const target = info.event || info;
        const eventId = target.id;
        if (!eventId) return;

        // A recurring event asks first, as Edit does: the popup's Delete used
        // to take the whole series when the user meant the one occurrence.
        // Every occurrence shares the series id, so the clicked one is
        // identified by its start.
        if (target.raw?.rrule) {
            const start = target.start && typeof target.start.toDate === 'function'
                ? target.start.toDate()
                : new Date(target.start);
            closeDetailPopup();
            setPendingDelete({ eventId, occurrence: toLocalISO(start) });
            return;
        }

        if (window.confirm(__('Are you sure you want to delete this event?', 'agenticdaisy-calendar'))) {
            closeDetailPopup();
            handleDeleteEvent(eventId);
        }
    };

    const handleDeleteTypeConfirm = (deleteType) => {
        const { eventId, occurrence } = pendingDelete;
        setPendingDelete(null);
        if (deleteType === 'instance') {
            handleDeleteOccurrence(eventId, occurrence);
        } else {
            handleDeleteEvent(eventId);
        }
    };

    const handleEditConfirm = (editType) => {
        setIsEditDialogOpen(false);
        if (editType === 'instance') {
            // Prepare data for a new single event based on this instance
            const newEvent = {
                ...selectedEvent,
                id: 0,
                rrule: '',
                isInstanceEdit: true,
                originalEventId: selectedEvent.id,
                instanceDate: selectedEvent.start
            };
            setSelectedEvent(newEvent);
        }
        setIsFormOpen(true);
    };

    // Duplication happens server-side so the copy keeps what the form never
    // held: participant statuses, the reminder, the venue and organizer
    // links, and the full recurrence. The old client-side version re-opened
    // the form with the visible fields and made the user press Save again,
    // which quietly dropped all of that.
    //
    // "Duplicate" asks for the dates to copy to (DuplicateDialog), then makes
    // one copy per date; each is moved there server-side before it shows.
    const handleDuplicate = (event) => {
        setIsFormOpen(false);
        setDuplicateSource(event);
    };

    const goToDate = (start) => {
        if (!calendarRef.current || !start) return;
        const [y, m, d] = start.slice(0, 10).split('-').map(Number);
        calendarRef.current.getInstance().setDate(new Date(y, m - 1, d));
        updateTitle();
        fetchEventsFromCalendar();
    };

    const handleDuplicateConfirm = async (starts, { openAfter }) => {
        const source = duplicateSource;
        setDuplicating(true);
        const created = [];
        const failed = [];
        // One at a time: each copy is a create, and the rate limiter counts them.
        for (const start of starts) {
            try {
                created.push(await apiFetch({
                    path: `/webcal/v1/events/${source.id}/duplicate`,
                    method: 'POST',
                    data: { start },
                }));
            } catch (error) {
                failed.push(`${start} (${error.message})`);
            }
        }
        setDuplicating(false);
        setDuplicateSource(null);

        if (failed.length > 0) {
            alert(sprintf(
                /* translators: %s: list of dates, each with the reason it failed */
                __('These copies could not be created: %s', 'agenticdaisy-calendar'),
                failed.join(', ')
            ));
        }

        if (openAfter && created.length === 1) {
            try {
                const copy = await apiFetch({ path: `/webcal/v1/events/${created[0].id}` });
                setSelectedEvent(copy);
                setIsFormOpen(true);
                goToDate(copy.start);
                return;
            } catch {
                // Fall through: the copy exists, it just did not open.
            }
        }

        if (created.length > 0 && returnIfHandedOff()) return;
        if (created.length > 0) {
            goToDate(created[0].start);
        } else {
            refetchEvents();
        }
    };

    const handleDeleteEvent = (eventId) => {
        apiFetch({
            path: `/webcal/v1/events/${eventId}`,
            method: 'DELETE',
        }).then(() => {
            setIsFormOpen(false);
            if (returnIfHandedOff()) return;
            refetchEvents();
        }).catch((error) => {
            alert(__('Error deleting event: ', 'agenticdaisy-calendar') + error.message);
        });
    };

    const handleDeleteOccurrence = (eventId, occurrence) => {
        apiFetch({
            path: `/webcal/v1/events/${eventId}?occurrence=${encodeURIComponent(occurrence)}`,
            method: 'DELETE',
        }).then(() => {
            setIsFormOpen(false);
            if (returnIfHandedOff()) return;
            refetchEvents();
        }).catch((error) => {
            alert(__('Error deleting occurrence: ', 'agenticdaisy-calendar') + error.message);
        });
    };

    const handleSaveEvent = (eventData) => {
        setSaveError(null);
        const method = eventData.id ? 'PUT' : 'POST';
        const url = eventData.id
            ? `/webcal/v1/events/${eventData.id}`
            : '/webcal/v1/events';

        apiFetch({
            path: url,
            method: method,
            data: eventData
        }).then(() => {
            setSaveError(null);
            setIsFormOpen(false);
            if (returnIfHandedOff()) return;
            refetchEvents();
        }).catch((error) => {
            if (error.code === 'webcal_conflict') {
                setSaveError({
                    type: 'conflict',
                    message: error.message,
                    conflicts: error.data?.conflicts || [],
                });
            } else {
                setSaveError({
                    type: 'error',
                    message: error.message,
                });
            }
        });
    };

    const [view, setView] = useState('month');

    // Update title when view changes
    useEffect(() => {
        setTimeout(() => updateTitle(), 0);
    }, [view]);

    const handleExport = (endpoint) => {
        const base = window.webcalApiSettings?.root || '/wp-json/';
        const nonce = window.webcalApiSettings?.nonce || '';
        const { start, end } = currentRange.current;
        let url = `${base}webcal/v1/events/${endpoint}?_wpnonce=${nonce}`;
        if (start) url += `&start_date=${encodeURIComponent(start)}`;
        if (end) url += `&end_date=${encodeURIComponent(end)}`;
        if (selectedCalendar) url += `&users=${encodeURIComponent(selectedCalendar)}`;
        window.location.href = url;
    };

    return (
        <div>
            <div style={{ marginBottom: '15px', display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <button className="button button-primary" onClick={handleAddEvent}>
                    {__('+ Add Event', 'agenticdaisy-calendar')}
                </button>
                <button
                    className="button"
                    onClick={() => handleExport('export')}
                    title={__('Download visible events as .ics file', 'agenticdaisy-calendar')}
                    style={{ display: 'inline-flex', alignItems: 'center' }}
                >
                    <DownloadIcon />{__('Export .ics', 'agenticdaisy-calendar')}
                </button>
                <button
                    className="button"
                    onClick={() => handleExport('export/csv')}
                    title={__('Download visible events as CSV spreadsheet', 'agenticdaisy-calendar')}
                    style={{ display: 'inline-flex', alignItems: 'center' }}
                >
                    <DownloadIcon />{__('Export CSV', 'agenticdaisy-calendar')}
                </button>
                <button className="button" onClick={handleToday}>{__('Today', 'agenticdaisy-calendar')}</button>
                <button className="button" onClick={handlePrev}>&lt;</button>
                <button className="button" onClick={handleNext}>&gt;</button>
                <span style={{ fontWeight: 600, fontSize: '16px', minWidth: '180px' }}>{title}</span>
                <select
                    value={selectedCalendar}
                    onChange={(e) => setSelectedCalendar(e.target.value)}
                    className="webcal-view-selector"
                >
                    <option value="">{__('All Calendars', 'agenticdaisy-calendar')}</option>
                    <option value="current_user">{__('My Calendar', 'agenticdaisy-calendar')}</option>
                    {sharedCalendars.map((cal) => (
                        <option key={cal.login} value={cal.login}>{cal.name}</option>
                    ))}
                </select>
                <div style={{ flexGrow: 1 }}></div>
                <select
                    value={view}
                    onChange={(e) => setView(e.target.value)}
                    className="webcal-view-selector"
                >
                    <option value="month">{__('Month', 'agenticdaisy-calendar')}</option>
                    <option value="week">{__('Week', 'agenticdaisy-calendar')}</option>
                    <option value="day">{__('Day', 'agenticdaisy-calendar')}</option>
                </select>
            </div>
            <Calendar
                ref={calendarRef}
                height={`${calendarHeight(900, view)}px`}
                view={view}
                useDetailPopup={true}
                useFormPopup={false}
                isReadOnly={false}
                // Honor WordPress' "week starts on" setting, as the frontend
                // does. Number(), not `|| 0`: wp_localize_script() casts every
                // scalar it passes to a string, and handing Toast UI "1"
                // rotates the day-name header out of step with the grid.
                week={{ taskView: false, startDayOfWeek }}
                month={{ startDayOfWeek }}
                // "+N more" below the day's events, as on the public calendar.
                theme={MONTH_MORE_THEME}
                // Toast UI draws its popup too short for the day's events.
                onClickMoreEventsBtn={onSeeMoreOpened}
                onSelectDateTime={handleSelectDateTime}
                onBeforeUpdateEvent={handleBeforeUpdateEvent}
                onBeforeDeleteEvent={handleBeforeDeleteEvent}
                events={events}
                calendars={calendarRegistry}
                template={{
                    ...MONTH_MORE_TEMPLATES,
                    monthGridHeader(model) {
                        const day = parseInt(model.date.split('-')[2], 10);
                        const cls = model.isToday
                            ? 'toastui-calendar-weekday-grid-date toastui-calendar-weekday-grid-date-decorator'
                            : 'toastui-calendar-weekday-grid-date';
                        return `<span class="${cls}" data-date="${model.date}">${day}</span>`;
                    },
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
                    popupDetailBody(event) {
                        const attachments = event.raw?.attachments || [];
                        const isHoliday = event.raw?.isHoliday;
                        const eventId = event.raw?.eventId;
                        let html = '';

                        if (isHoliday) {
                            html += `<div style="margin-bottom:10px;padding:4px 8px;background:#fcf0f1;color:#d63638;border-radius:3px;font-size:11px;font-weight:600;display:inline-block;border:1px solid #f86368">${__('Global Holiday', 'agenticdaisy-calendar')}</div>`;
                        }

                        const mapLink = buildMapLink(event);
                        if (mapLink) {
                            html += `<div style="margin-bottom:8px">${mapLink}</div>`;
                        }
                        // The Online Meeting URL, as the public calendar's popup shows it.
                        const conference = {
                            conference_url: event.raw?.conferenceUrl,
                            conference_label: event.raw?.conferenceLabel,
                        };
                        const conferenceHtml = conferenceLinkHtml(conference);
                        if (conferenceHtml) {
                            html += `<div style="margin-bottom:8px">${conferenceHtml}</div>`;
                        }

                        const featuredImageUrl = event.raw?.featuredImageUrl;
                        if (featuredImageUrl && /^https?:\/\//i.test(featuredImageUrl)) {
                            html += `<img src="${featuredImageUrl.replace(/"/g, '&quot;')}" alt="" style="max-width:100%;max-height:120px;border-radius:4px;margin-bottom:8px;display:block;object-fit:cover" />`;
                        }

                        if (event.body && event.body.trim()) {
                            const isHtml = /<[a-z][\s\S]*>/i.test(event.body);
                            if (isHtml) {
                                html += `<div class="webcal-popup-html-desc" style="margin:0 0 8px">${event.body}</div>`;
                            } else {
                                html += `<p style="margin:0 0 8px;white-space:pre-wrap">${event.body}</p>`;
                            }
                        }
                        html += eventDetailsHtml(event.raw?.details);
                        if (attachments.length > 0) {
                            html += '<div style="margin-top:8px;border-top:1px solid #eee;padding-top:8px">';
                            html += `<strong style="font-size:12px">${__('Attachments', 'agenticdaisy-calendar')}</strong>`;
                            attachments.forEach(a => {
                                const isImage = /\.(jpe?g|png|gif|webp|svg)$/i.test(a.filename);
                                if (isImage) {
                                    html += `<div style="margin:6px 0"><a href="${a.url}" target="_blank" rel="noopener"><img src="${a.url}" alt="${a.filename}" style="max-width:200px;max-height:120px;border-radius:4px;display:block" /></a></div>`;
                                }
                                html += `<div style="margin:4px 0;font-size:12px"><a href="${a.url}" target="_blank" rel="noopener" style="color:#2271b1;text-decoration:underline;font-weight:500">${a.filename}</a></div>`;
                            });
                            html += '</div>';
                        }
                        if (eventId) {
                            const eventUrl = event.raw?.eventUrl;
                            const root = window.webcalApiSettings?.root || '/wp-json/';
                            const nonce = window.webcalApiSettings?.nonce || '';
                            const icsUrl = `${root}webcal/v1/events/${eventId}/export?_wpnonce=${nonce}`;
                            html += `<div style="margin-top:8px;padding-top:8px;border-top:1px solid #eee">`;
                            if (eventUrl) {
                                html += `<a href="${eventUrl}" target="_blank" style="color:#2271b1;text-decoration:underline;font-size:12px;font-weight:600;display:block;margin-bottom:6px">${__('View Event Page', 'agenticdaisy-calendar')} &rarr;</a>`;
                            }
                            html += `<a href="${icsUrl}" style="color:#2271b1;text-decoration:underline;font-size:12px;display:inline-flex;align-items:center;font-weight:500" title="${__('Download ICS', 'agenticdaisy-calendar')}">${downloadIconSvg}${__('Download .ics', 'agenticdaisy-calendar')}</a>`;
                            html += `<div style="margin-top:6px"><span style="font-size:11px;color:#50575e;margin-right:6px;font-weight:500">${__('Add to:', 'agenticdaisy-calendar')}</span>${buildAddToCalendarLinks({ ...event, location: addToCalendarLocation({ location: event.location, conference_url: event.raw?.conferenceUrl }) })}</div>`;
                            html += buildShareLinks(event);
                            html += `</div>`;
                        }
                        return html;
                    },
                }}
            />
            <EventForm
                isOpen={isFormOpen}
                event={selectedEvent}
                onRequestClose={() => { setIsFormOpen(false); setSaveError(null); returnIfHandedOff(); }}
                onSave={handleSaveEvent}
                onDelete={handleDeleteEvent}
                onDeleteOccurrence={handleDeleteOccurrence}
                onDuplicate={handleDuplicate}
                saveError={saveError}
            />
            <EditTypeDialog
                isOpen={isEditDialogOpen}
                onRequestClose={() => { setIsEditDialogOpen(false); returnIfHandedOff(); }}
                onConfirm={handleEditConfirm}
            />
            <DuplicateDialog
                isOpen={duplicateSource !== null}
                event={duplicateSource}
                busy={duplicating}
                onRequestClose={() => { if (!duplicating) { setDuplicateSource(null); returnIfHandedOff(); } }}
                onConfirm={handleDuplicateConfirm}
            />
            <EditTypeDialog
                mode="delete"
                isOpen={pendingDelete !== null}
                onRequestClose={() => setPendingDelete(null)}
                onConfirm={handleDeleteTypeConfirm}
            />
        </div>
    );
};

document.addEventListener('DOMContentLoaded', () => {
    // Set up api-fetch nonce (shared by all mount points)
    apiFetch.use(apiFetch.createNonceMiddleware(webcalApiSettings.nonce));
    apiFetch.use(apiFetch.createRootURLMiddleware(webcalApiSettings.root));

    const container = document.getElementById('webcalendar-admin-root');
    if (container) {
        render(<App />, container);
    }

    const catContainer = document.getElementById('webcalendar-categories-root');
    if (catContainer) {
        render(<CategoryManager />, catContainer);
    }

    // RemoteCalendarManager (#webcalendar-remote-root) is rendered by the
    // premium-remote-calendars bundle — stripped from the free build.

    const holidayContainer = document.getElementById('webcalendar-holidays-admin-root');
    if (holidayContainer) {
        render(<HolidayManager />, holidayContainer);
    }

    const sharedContainer = document.getElementById('webcalendar-shared-calendars-root');
    if (sharedContainer) {
        render(<SharedCalendarManager />, sharedContainer);
    }

    const layersContainer = document.getElementById('webcalendar-layers-root');
    if (layersContainer) {
        render(<LayerManager />, layersContainer);
    }

    const extraFieldsContainer = document.getElementById('webcalendar-extra-fields-root');
    if (extraFieldsContainer) {
        render(<ExtraFieldsManager />, extraFieldsContainer);
    }

    const venuesContainer = document.getElementById('webcalendar-venues-root');
    if (venuesContainer) {
        render(
            <PlaceManager
                kind="venues"
                fields={[
                    { name: 'address', label: __('Address', 'agenticdaisy-calendar') },
                    { name: 'city', label: __('City', 'agenticdaisy-calendar') },
                    { name: 'state', label: __('State or region', 'agenticdaisy-calendar') },
                    { name: 'zip', label: __('Postal code', 'agenticdaisy-calendar') },
                    { name: 'country', label: __('Country', 'agenticdaisy-calendar') },
                    { name: 'phone', label: __('Phone', 'agenticdaisy-calendar') },
                    { name: 'url', label: __('Website', 'agenticdaisy-calendar') },
                    { name: 'latitude', label: __('Latitude', 'agenticdaisy-calendar') },
                    { name: 'longitude', label: __('Longitude', 'agenticdaisy-calendar') },
                ]}
            />,
            venuesContainer
        );
    }

    const organizersContainer = document.getElementById('webcalendar-organizers-root');
    if (organizersContainer) {
        render(
            <PlaceManager
                kind="organizers"
                fields={[
                    { name: 'email', label: __('Email', 'agenticdaisy-calendar') },
                    { name: 'phone', label: __('Phone', 'agenticdaisy-calendar') },
                    { name: 'url', label: __('Website', 'agenticdaisy-calendar') },
                ]}
            />,
            organizersContainer
        );
    }

    // SubmissionQueue (#webcalendar-submissions-root) is rendered by the
    // premium-submissions bundle — stripped from the free build.
});
