import { useEffect, useCallback, forwardRef, useImperativeHandle } from '@wordpress/element';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Button } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import './DescriptionEditor.css';

const ToolbarButton = ({ editor, command, isActive, label, title }) => (
    <Button
        isSmall
        isPressed={editor.isActive(isActive)}
        onClick={() => command()}
        aria-label={title}
        title={title}
    >
        {label}
    </Button>
);

const DescriptionEditor = forwardRef(({ initialContent, onChange }, ref) => {
    const editor = useEditor({
        extensions: [StarterKit],
        content: initialContent || '',
        onUpdate: ({ editor: ed }) => {
            onChange(ed.getHTML());
        },
    });

    useImperativeHandle(ref, () => ({
        setContent: (content) => {
            if (editor) {
                editor.commands.setContent(content || '');
            }
        },
        getHTML: () => editor?.getHTML() || '',
    }), [editor]);

    const handleLink = useCallback(() => {
        if (!editor) return;
        const previousUrl = editor.getAttributes('link')?.href || '';
        const url = window.prompt(__('URL:', 'agenticdaisy-calendar'), previousUrl);
        if (url === null) return;
        if (url === '') {
            editor.chain().focus().extendMarkRange('link').unsetLink().run();
        } else {
            editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
        }
    }, [editor]);

    if (!editor) {
        return null;
    }

    return (
        <div className="webcal-description-editor">
            <label className="components-base-control__label" style={{ display: 'block', marginBottom: '4px' }}>
                {__('Description', 'agenticdaisy-calendar')}
            </label>
            <div className="webcal-description-toolbar" role="toolbar" aria-label={__('Formatting options', 'agenticdaisy-calendar')}>
                <ToolbarButton
                    editor={editor}
                    command={() => editor.chain().focus().toggleBold().run()}
                    isActive="bold"
                    label={<strong>B</strong>}
                    title={__('Bold', 'agenticdaisy-calendar')}
                />
                <ToolbarButton
                    editor={editor}
                    command={() => editor.chain().focus().toggleItalic().run()}
                    isActive="italic"
                    label={<em>I</em>}
                    title={__('Italic', 'agenticdaisy-calendar')}
                />
                <ToolbarButton
                    editor={editor}
                    command={() => editor.chain().focus().toggleStrike().run()}
                    isActive="strike"
                    label={<s>S</s>}
                    title={__('Strikethrough', 'agenticdaisy-calendar')}
                />
                <ToolbarButton
                    editor={editor}
                    command={() => editor.chain().focus().toggleBulletList().run()}
                    isActive="bulletList"
                    label="&bull;"
                    title={__('Bullet List', 'agenticdaisy-calendar')}
                />
                <ToolbarButton
                    editor={editor}
                    command={() => editor.chain().focus().toggleOrderedList().run()}
                    isActive="orderedList"
                    label="1."
                    title={__('Ordered List', 'agenticdaisy-calendar')}
                />
                <ToolbarButton
                    editor={editor}
                    command={() => editor.chain().focus().toggleBlockquote().run()}
                    isActive="blockquote"
                    label="&ldquo;"
                    title={__('Blockquote', 'agenticdaisy-calendar')}
                />
                <Button
                    isSmall
                    onClick={() => editor.chain().focus().setHorizontalRule().run()}
                    aria-label={__('Horizontal Rule', 'agenticdaisy-calendar')}
                    title={__('Horizontal Rule', 'agenticdaisy-calendar')}
                >
                    &mdash;
                </Button>
            </div>
            <EditorContent editor={editor} />
        </div>
    );
});

DescriptionEditor.displayName = 'DescriptionEditor';

export default DescriptionEditor;
