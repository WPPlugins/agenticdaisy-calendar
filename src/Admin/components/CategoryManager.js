import { useState, useEffect, useCallback } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';

/**
 * Build a composite key string from a category's id and owner.
 * The webcal_categories table uses PRIMARY KEY (cat_id, cat_owner),
 * so cat_id alone is not unique.
 */
const catKey = (cat) => `${cat.id}:${cat.owner ?? ''}`;

const ColorSwatch = ({ color }) => (
    <span
        style={{
            display: 'inline-block',
            width: 20,
            height: 20,
            borderRadius: '50%',
            backgroundColor: color,
            border: '1px solid #ddd',
            verticalAlign: 'middle',
        }}
    />
);

const CategoryManager = () => {
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [newName, setNewName] = useState('');
    const [newColor, setNewColor] = useState('#0073aa');
    const [newDescription, setNewDescription] = useState('');
    const [editingKey, setEditingKey] = useState(null);
    const [editName, setEditName] = useState('');
    const [editColor, setEditColor] = useState('');
    const [editDescription, setEditDescription] = useState('');
    const [selectedKeys, setSelectedKeys] = useState([]);
    const [mergeModalOpen, setMergeModalOpen] = useState(false);
    const [mergeTargetKey, setMergeTargetKey] = useState(null);
    const [saving, setSaving] = useState(false);

    const fetchCategories = useCallback(() => {
        setLoading(true);
        apiFetch({ path: '/webcal/v1/categories' })
            .then((data) => {
                setCategories(data);
                setLoading(false);
            })
            .catch(() => {
                setCategories([]);
                setLoading(false);
            });
    }, []);

    useEffect(() => {
        fetchCategories();
    }, [fetchCategories]);

    const handleAdd = () => {
        if (!newName.trim() || saving) return;
        setSaving(true);
        apiFetch({
            path: '/webcal/v1/categories',
            method: 'POST',
            data: { name: newName.trim(), color: newColor, description: newDescription.trim() },
        })
            .then((cat) => {
                setCategories((prev) => [...prev, cat]);
                setNewName('');
                setNewColor('#0073aa');
                setNewDescription('');
                setSaving(false);
            })
            .catch(() => {
                alert(__('Failed to create category.', 'agenticdaisy-calendar'));
                setSaving(false);
            });
    };

    const startEdit = (cat) => {
        setEditingKey(catKey(cat));
        setEditName(cat.name);
        setEditColor(cat.color);
        setEditDescription(cat.description || '');
    };

    const saveEdit = () => {
        if (!editName.trim() || saving || !editingKey) return;
        setSaving(true);
        const editCat = categories.find((c) => catKey(c) === editingKey);
        if (!editCat) return;

        apiFetch({
            path: `/webcal/v1/categories/${editCat.id}`,
            method: 'PUT',
            data: { name: editName.trim(), color: editColor, description: editDescription.trim(), owner: editCat.owner ?? '' },
        })
            .then((updated) => {
                setCategories((prev) =>
                    prev.map((c) => (catKey(c) === editingKey ? updated : c))
                );
                setEditingKey(null);
                setSaving(false);
            })
            .catch(() => {
                alert(__('Failed to update category.', 'agenticdaisy-calendar'));
                setSaving(false);
            });
    };

    const handleDelete = (cat) => {
        const key = catKey(cat);
        const msg =
            cat.event_count > 0
                ? `${cat.name} ${__('is used by', 'agenticdaisy-calendar')} ${cat.event_count} ${__('event(s). Events will be uncategorized. Delete?', 'agenticdaisy-calendar')}`
                : `${__('Delete category', 'agenticdaisy-calendar')} "${cat.name}"?`;

        if (!confirm(msg)) return;

        apiFetch({
            path: `/webcal/v1/categories/${cat.id}`,
            method: 'DELETE',
            data: { owner: cat.owner ?? '' },
        })
            .then(() => {
                setCategories((prev) => prev.filter((c) => catKey(c) !== key));
                setSelectedKeys((prev) => prev.filter((k) => k !== key));
            })
            .catch(() => {
                alert(__('Failed to delete category.', 'agenticdaisy-calendar'));
            });
    };

    const toggleSelect = (key) => {
        setSelectedKeys((prev) =>
            prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]
        );
    };

    const openMergeModal = () => {
        if (selectedKeys.length < 2) {
            alert(__('Select at least 2 categories to merge.', 'agenticdaisy-calendar'));
            return;
        }
        setMergeTargetKey(selectedKeys[0]);
        setMergeModalOpen(true);
    };

    const handleMerge = () => {
        if (!mergeTargetKey || saving) return;
        setSaving(true);
        const targetCat = categories.find((c) => catKey(c) === mergeTargetKey);
        if (!targetCat) return;

        const sourceCats = categories.filter(
            (c) => selectedKeys.includes(catKey(c)) && catKey(c) !== mergeTargetKey
        );

        apiFetch({
            path: '/webcal/v1/categories/merge',
            method: 'POST',
            data: {
                target_id: targetCat.id,
                target_owner: targetCat.owner ?? '',
                sources: sourceCats.map((c) => ({ id: c.id, owner: c.owner ?? '' })),
            },
        })
            .then(() => {
                setMergeModalOpen(false);
                setSelectedKeys([]);
                setSaving(false);
                fetchCategories();
            })
            .catch(() => {
                alert(__('Failed to merge categories.', 'agenticdaisy-calendar'));
                setSaving(false);
            });
    };

    const handleEditKeyDown = (e) => {
        if (e.key === 'Enter') {
            saveEdit();
        } else if (e.key === 'Escape') {
            setEditingKey(null);
        }
    };

    const handleAddKeyDown = (e) => {
        if (e.key === 'Enter') {
            handleAdd();
        }
    };

    if (loading) {
        return <p>{__('Loading categories...', 'agenticdaisy-calendar')}</p>;
    }

    const selectedCats = categories.filter((c) => selectedKeys.includes(catKey(c)));

    return (
        <div>
            <div style={{ marginBottom: 20, display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    onKeyDown={handleAddKeyDown}
                    placeholder={__('New category name', 'agenticdaisy-calendar')}
                    className="regular-text"
                    style={{ width: 200 }}
                />
                <input
                    type="color"
                    value={newColor}
                    onChange={(e) => setNewColor(e.target.value)}
                    style={{ width: 40, height: 32, padding: 0, border: '1px solid #ddd', cursor: 'pointer' }}
                />
                <input
                    type="text"
                    value={newDescription}
                    onChange={(e) => setNewDescription(e.target.value)}
                    onKeyDown={handleAddKeyDown}
                    maxLength={300}
                    placeholder={__('Description (optional)', 'agenticdaisy-calendar')}
                    aria-label={__('New category description', 'agenticdaisy-calendar')}
                    className="regular-text webcal-category-description-input"
                    style={{ width: 280 }}
                />
                <button
                    className="button button-primary"
                    onClick={handleAdd}
                    disabled={!newName.trim() || saving}
                >
                    {__('Add Category', 'agenticdaisy-calendar')}
                </button>

                {webcalApiSettings.features?.category_merge && (
                    <button
                        className="button"
                        onClick={openMergeModal}
                        disabled={selectedKeys.length < 2}
                        style={{ marginLeft: 16 }}
                        title={selectedKeys.length < 2 ? __('Select 2 or more categories to merge', 'agenticdaisy-calendar') : ''}
                    >
                        {__('Merge Selected', 'agenticdaisy-calendar')}{selectedKeys.length > 0 ? ` (${selectedKeys.length})` : ''}
                    </button>
                )}
            </div>

            <table className="wp-list-table widefat fixed striped">
                <thead>
                    <tr>
                        <th style={{ width: 30 }} />
                        <th style={{ width: 40 }}>{__('Color', 'agenticdaisy-calendar')}</th>
                        <th>{__('Name', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: 80 }}>{__('Events', 'agenticdaisy-calendar')}</th>
                        <th style={{ width: 150 }}>{__('Actions', 'agenticdaisy-calendar')}</th>
                    </tr>
                </thead>
                <tbody>
                    {categories.length === 0 && (
                        <tr>
                            <td colSpan="5" style={{ textAlign: 'center' }}>
                                {__('No categories found. Add one above.', 'agenticdaisy-calendar')}
                            </td>
                        </tr>
                    )}
                    {categories.map((cat) => {
                        const key = catKey(cat);
                        return (
                        <tr key={key}>
                            <td>
                                <input
                                    type="checkbox"
                                    checked={selectedKeys.includes(key)}
                                    onChange={() => toggleSelect(key)}
                                />
                            </td>
                            <td>
                                {editingKey === key ? (
                                    <input
                                        type="color"
                                        value={editColor}
                                        onChange={(e) => setEditColor(e.target.value)}
                                        style={{ width: 30, height: 24, padding: 0, border: '1px solid #ddd', cursor: 'pointer' }}
                                    />
                                ) : (
                                    <ColorSwatch color={cat.color} />
                                )}
                            </td>
                            <td>
                                {editingKey === key ? (
                                    <input
                                        type="text"
                                        value={editName}
                                        onChange={(e) => setEditName(e.target.value)}
                                        onKeyDown={handleEditKeyDown}
                                        onBlur={(e) => {
                                            // Don't save if focus moved to the color picker or
                                            // the description — the edit is not finished.
                                            if (e.relatedTarget?.type === 'color') return;
                                            if (e.relatedTarget?.classList?.contains('webcal-category-description-edit')) return;
                                            saveEdit();
                                        }}
                                        autoFocus
                                        className="regular-text"
                                        style={{ width: '100%' }}
                                    />
                                ) : (
                                    cat.name
                                )}
                                {editingKey === key ? (
                                    <textarea
                                        value={editDescription}
                                        onChange={(e) => setEditDescription(e.target.value)}
                                        maxLength={300}
                                        rows={2}
                                        placeholder={__('Description (optional)', 'agenticdaisy-calendar')}
                                        aria-label={__('Category description', 'agenticdaisy-calendar')}
                                        className="webcal-category-description-edit"
                                        style={{ width: '100%', marginTop: 6 }}
                                    />
                                ) : (
                                    cat.description && (
                                        <div className="webcal-category-description" style={{ color: '#646970', fontSize: 12, marginTop: 2 }}>
                                            {cat.description}
                                        </div>
                                    )
                                )}
                            </td>
                            <td>{cat.event_count}</td>
                            <td>
                                {editingKey === key ? (
                                    <button
                                        className="button button-small"
                                        onClick={saveEdit}
                                        disabled={saving}
                                    >
                                        {__('Save', 'agenticdaisy-calendar')}
                                    </button>
                                ) : (
                                    <>
                                        <button
                                            className="button button-small"
                                            onClick={() => startEdit(cat)}
                                        >
                                            {__('Edit', 'agenticdaisy-calendar')}
                                        </button>{' '}
                                        <button
                                            className="button button-small button-link-delete"
                                            onClick={() => handleDelete(cat)}
                                        >
                                            {__('Delete', 'agenticdaisy-calendar')}
                                        </button>
                                    </>
                                )}
                            </td>
                        </tr>
                        );
                    })}
                </tbody>
            </table>

            {mergeModalOpen && (
                <div
                    style={{
                        position: 'fixed',
                        inset: 0,
                        backgroundColor: 'rgba(0,0,0,0.5)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        zIndex: 100000,
                    }}
                    onClick={() => setMergeModalOpen(false)}
                >
                    <div
                        style={{
                            background: '#fff',
                            padding: 24,
                            borderRadius: 4,
                            maxWidth: 400,
                            width: '100%',
                            boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
                        }}
                        onClick={(e) => e.stopPropagation()}
                    >
                        <h3 style={{ marginTop: 0 }}>{__('Merge Categories', 'agenticdaisy-calendar')}</h3>
                        <p>
                            {__('All events from the other categories will be reassigned to the target. The other categories will be deleted.', 'agenticdaisy-calendar')}
                        </p>
                        <label style={{ fontWeight: 600, display: 'block', marginBottom: 8 }}>
                            {__('Keep as target:', 'agenticdaisy-calendar')}
                        </label>
                        <select
                            value={mergeTargetKey || ''}
                            onChange={(e) => setMergeTargetKey(e.target.value)}
                            style={{ width: '100%', marginBottom: 16 }}
                        >
                            {selectedCats.map((c) => (
                                <option key={catKey(c)} value={catKey(c)}>
                                    {c.name} ({c.event_count} {__('events', 'agenticdaisy-calendar')})
                                </option>
                            ))}
                        </select>
                        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                            <button
                                className="button"
                                onClick={() => setMergeModalOpen(false)}
                            >
                                {__('Cancel', 'agenticdaisy-calendar')}
                            </button>
                            <button
                                className="button button-primary"
                                onClick={handleMerge}
                                disabled={saving}
                            >
                                {__('Merge', 'agenticdaisy-calendar')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default CategoryManager;
