import { SelectControl } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { useState, useEffect } from '@wordpress/element';
import apiFetch from '@wordpress/api-fetch';

const CategorySelector = ({ value, onChange }) => {
    const [options, setOptions] = useState([]);

    useEffect(() => {
        apiFetch({ path: '/webcal/v1/categories' }).then((data) => {
            const newOptions = data.map(cat => ({
                label: cat.name,
                value: cat.id
            }));
            setOptions([{ label: __('Select Category', 'agenticdaisy-calendar'), value: '' }, ...newOptions]);
        });
    }, []);

    return (
        <div className="webcal-category-selector" style={{ marginTop: '15px' }}>
            <SelectControl
                label={__('Category', 'agenticdaisy-calendar')}
                value={value}
                options={options}
                onChange={(val) => onChange(parseInt(val))}
            />
        </div>
    );
};

export default CategorySelector;
