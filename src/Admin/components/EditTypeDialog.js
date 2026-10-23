import {
    Button,
    Modal,
    PanelBody,
    RadioControl
} from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

/**
 * Asks whether an edit or a delete of a recurring event applies to the one
 * occurrence that was clicked or to the whole series. `mode` picks the
 * wording; the choice handed to onConfirm is 'instance' or 'series' either way.
 */
const EditTypeDialog = ({ isOpen, onRequestClose, onConfirm, mode = 'edit' }) => {
    const [editType, setEditType] = useState('instance');

    if (!isOpen) return null;

    const isDelete = mode === 'delete';

    return (
        <Modal
            title={isDelete
                ? __('Delete Recurring Event', 'agenticdaisy-calendar')
                : __('Edit Recurring Event', 'agenticdaisy-calendar')}
            className={isDelete ? 'webcal-delete-type-dialog' : 'webcal-edit-type-dialog'}
            onRequestClose={onRequestClose}
        >
            <PanelBody>
                <p>{isDelete
                    ? __('This is a recurring event. Do you want to delete only this occurrence or the entire series?', 'agenticdaisy-calendar')
                    : __('This is a recurring event. Do you want to edit only this occurrence or the entire series?', 'agenticdaisy-calendar')}</p>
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
                    <Button
                        isPrimary
                        isDestructive={isDelete}
                        onClick={() => onConfirm(editType)}
                    >
                        {isDelete
                            ? __('Delete', 'agenticdaisy-calendar')
                            : __('Continue', 'agenticdaisy-calendar')}
                    </Button>
                </div>
            </PanelBody>
        </Modal>
    );
};

export default EditTypeDialog;
