import { Button } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { useMemo } from '@wordpress/element';

const AttachmentSelector = ({ value = [], onChange }) => {
    const openMediaLibrary = () => {
        const frame = window.wp.media({
            title: __('Select Attachments', 'agenticdaisy-calendar'),
            multiple: true,
            button: {
                text: __('Add to Event', 'agenticdaisy-calendar')
            }
        });

        frame.on('select', () => {
            const selections = frame.state().get('selection');
            const newAttachments = selections.map((attachment) => {
                const data = attachment.toJSON();
                return {
                    id: data.id,
                    url: data.url,
                    filename: data.filename
                };
            });
            onChange([...value, ...newAttachments]);
        });

        frame.open();
    };

    const removeAttachment = (id) => {
        onChange(value.filter(a => a.id !== id));
    };

    return (
        <div className="webcal-attachment-selector" style={{ marginTop: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px' }}>{__('Attachments', 'agenticdaisy-calendar')}</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
                {value.map((attachment) => (
                    <div key={attachment.id} style={{ 
                        padding: '5px 10px', 
                        background: '#f0f0f0', 
                        border: '1px solid #ccc',
                        borderRadius: '3px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px'
                    }}>
                        <span>{attachment.filename}</span>
                        <Button 
                            isDestructive 
                            isSmall 
                            variant="link" 
                            onClick={() => removeAttachment(attachment.id)}
                        >
                            &times;
                        </Button>
                    </div>
                ))}
            </div>
            <Button isSecondary onClick={openMediaLibrary}>
                {__('Add Attachments', 'agenticdaisy-calendar')}
            </Button>
        </div>
    );
};

export default AttachmentSelector;
