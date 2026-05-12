import { useState, useEffect } from '@wordpress/element';
import { Notice, Spinner, Placeholder } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';

const HolidayManager = () => {
    const [holidays, setHolidays] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [isImporting, setIsImporting] = useState(false);
    const [newName, setNewName] = useState('');
    const [newDate, setNewDate] = useState('');
    const [notice, setNotice] = useState(null);

    const [sources, setSources] = useState([]);
    const [selectedSource, setSelectedSource] = useState('');
    const [selectedCountry, setSelectedCountry] = useState('');

    const fetchHolidays = () => {
        setIsLoading(true);
        apiFetch({ path: '/webcal/v1/holidays' })
            .then((data) => {
                setHolidays(data.sort((a, b) => new Date(a.start) - new Date(b.start)));
                setIsLoading(false);
            })
            .catch((err) => {
                setNotice({ type: 'error', message: err.message || __('Failed to fetch holidays', 'agenticdaisy-calendar') });
                setIsLoading(false);
            });
    };

    const fetchSources = () => {
        apiFetch({ path: '/webcal/v1/holidays/sources' })
            .then((data) => {
                setSources(data);
                if (data.length > 0) {
                    setSelectedSource(data[0].id);
                    const countries = data[0].countries || [];
                    // Default to US if available, otherwise first country
                    const usEntry = countries.find((c) => c.code === 'US');
                    setSelectedCountry(usEntry ? usEntry.code : (countries[0]?.code || ''));
                }
            })
            .catch((err) => {
                setNotice({ type: 'error', message: err.message || __('Failed to fetch holiday sources', 'agenticdaisy-calendar') });
            });
    };

    useEffect(() => {
        fetchHolidays();
        fetchSources();
    }, []);

    const currentSource = sources.find((s) => s.id === selectedSource);
    const currentCountries = currentSource?.countries || [];

    const handleSourceChange = (sourceId) => {
        setSelectedSource(sourceId);
        const source = sources.find((s) => s.id === sourceId);
        const countries = source?.countries || [];
        const usEntry = countries.find((c) => c.code === 'US' || c.code === 'usa');
        setSelectedCountry(usEntry ? usEntry.code : (countries[0]?.code || ''));
    };

    const handleImportStandard = () => {
        if (!selectedSource || !selectedCountry) return;

        setIsImporting(true);
        apiFetch({
            path: '/webcal/v1/holidays/import',
            method: 'POST',
            data: { source: selectedSource, country: selectedCountry }
        })
        .then((resp) => {
            const countryName = currentCountries.find((c) => c.code === selectedCountry)?.name || selectedCountry;
            setNotice({
                type: 'success',
                message: `${countryName} holidays imported successfully for ${resp.year}`
            });
            fetchHolidays();
        })
        .catch((err) => {
            setNotice({ type: 'error', message: err.message || __('Failed to import holidays', 'agenticdaisy-calendar') });
        })
        .finally(() => setIsImporting(false));
    };

    const handleAddHoliday = (e) => {
        e.preventDefault();
        if (!newName || !newDate) return;

        setIsSaving(true);
        apiFetch({
            path: '/webcal/v1/holidays',
            method: 'POST',
            data: { name: newName, date: newDate }
        })
        .then(() => {
            setNewName('');
            setNewDate('');
            setNotice({ type: 'success', message: __('Holiday added successfully', 'agenticdaisy-calendar') });
            fetchHolidays();
        })
        .catch((err) => {
            setNotice({ type: 'error', message: err.message || __('Failed to add holiday', 'agenticdaisy-calendar') });
        })
        .finally(() => setIsSaving(false));
    };

    const handleDelete = (id) => {
        if (!window.confirm(__('Are you sure you want to delete this holiday?', 'agenticdaisy-calendar'))) return;

        apiFetch({
            path: `/webcal/v1/holidays/${id}`,
            method: 'DELETE'
        })
        .then(() => {
            setNotice({ type: 'success', message: __('Holiday deleted', 'agenticdaisy-calendar') });
            fetchHolidays();
        })
        .catch((err) => {
            setNotice({ type: 'error', message: err.message || __('Failed to delete holiday', 'agenticdaisy-calendar') });
        });
    };

    if (isLoading) {
        return <Placeholder><Spinner /> {__('Loading holidays...', 'agenticdaisy-calendar')}</Placeholder>;
    }

    return (
        <div className="webcal-holiday-manager">
            {notice && (
                <Notice status={notice.type} onRemove={() => setNotice(null)}>
                    {notice.message}
                </Notice>
            )}

            <form onSubmit={handleAddHoliday} style={{ marginBottom: 20, display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={__('Holiday name', 'agenticdaisy-calendar')}
                    className="regular-text"
                    style={{ width: 250 }}
                />
                <input
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    style={{ height: 30 }}
                />
                <button
                    className="button button-primary"
                    type="submit"
                    disabled={isSaving || !newName || !newDate}
                >
                    {isSaving ? __('Saving...', 'agenticdaisy-calendar') : __('Add Holiday', 'agenticdaisy-calendar')}
                </button>
            </form>

            <div style={{ marginBottom: 20, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <select
                    value={selectedSource}
                    onChange={(e) => handleSourceChange(e.target.value)}
                    style={{ height: 30 }}
                >
                    {sources.map((s) => (
                        <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                </select>
                <select
                    value={selectedCountry}
                    onChange={(e) => setSelectedCountry(e.target.value)}
                    style={{ height: 30 }}
                >
                    {currentCountries.map((c) => (
                        <option key={c.code} value={c.code}>{c.name}</option>
                    ))}
                </select>
                <button
                    className="button"
                    type="button"
                    onClick={handleImportStandard}
                    disabled={isImporting || !selectedSource || !selectedCountry}
                >
                    {isImporting ? __('Importing...', 'agenticdaisy-calendar') : __('Import Holidays', 'agenticdaisy-calendar')}
                </button>
            </div>

            {holidays.length === 0 ? (
                <p>{__('No global holidays defined.', 'agenticdaisy-calendar')}</p>
            ) : (
                <table className="wp-list-table widefat fixed striped">
                    <thead>
                        <tr>
                            <th>{__('Name', 'agenticdaisy-calendar')}</th>
                            <th>{__('Date', 'agenticdaisy-calendar')}</th>
                            <th style={{ width: 100 }}>{__('Actions', 'agenticdaisy-calendar')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {holidays.map((h) => (
                            <tr key={h.id}>
                                <td><strong>{h.title}</strong></td>
                                <td>{new Date(h.start).toLocaleDateString()}</td>
                                <td>
                                    <button
                                        className="button button-small button-link-delete"
                                        onClick={() => handleDelete(h.id)}
                                    >
                                        {__('Delete', 'agenticdaisy-calendar')}
                                    </button>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            )}
        </div>
    );
};

export default HolidayManager;
