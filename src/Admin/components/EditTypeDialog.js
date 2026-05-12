import { 
    Button, 
    Modal, 
    PanelBody, 
    RadioControl 
} from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

const EditTypeDialog = ({ isOpen, onRequestClose, onConfirm }) => {
    const [editType, setEditType] = useState('instance');

    if (!isOpen) return null;

    return (
        <Modal
            title={__('Edit Recurring Event', 'agenticdaisy-calendar')}
            onRequestClose={onRequestClose}
        >
            <PanelBody>
                <p>{__('This is a recurring event. Do you want to edit only this occurrence or the entire series?', 'agenticdaisy-calendar')}</p>
                <RadioControl
                    selected={editType}
                    options={[
                        { label: __('Only this occurrence', 'agenticdaisy-calendar'), value: 'instance' },
                        { label: __('The entire series', 'agenticdaisy-calendar'), value: 'series' },
                    ]}
                    onChange={setEditType}
                />
                <div style={{ marginTop: '20px', display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                    <Button isSecondary onClick={onRequestClose}>
                        {__('Cancel', 'agenticdaisy-calendar')}
                    </Button>
                    <Button isPrimary onClick={() => onConfirm(editType)}>
                        {__('Continue', 'agenticdaisy-calendar')}
                    </Button>
                </div>
            </PanelBody>
        </Modal>
    );
};

export default EditTypeDialog;
