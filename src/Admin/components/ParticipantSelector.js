import { useState, useEffect } from '@wordpress/element';
import { FormTokenField } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import apiFetch from '@wordpress/api-fetch';

const ParticipantSelector = ({ value, onChange }) => {
    const [suggestions, setSuggestions] = useState([]);
    const [userMap, setUserMap] = useState({});

    const handleSearch = (search) => {
        if (search.length < 2) return;

        apiFetch({
            path: `/webcal/v1/users?search=${search}`
        }).then((users) => {
            const newSuggestions = users.map(u => u.login);
            const newMap = { ...userMap };
            users.forEach(u => {
                newMap[u.login] = u.name;
            });
            setSuggestions(newSuggestions);
            setUserMap(newMap);
        });
    };

    return (
        <div className="webcal-participant-selector">
            <FormTokenField
                label={__('Participants', 'agenticdaisy-calendar')}
                value={value}
                suggestions={suggestions}
                onChange={onChange}
                onInputChange={handleSearch}
            />
        </div>
    );
};

export default ParticipantSelector;
