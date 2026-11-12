/**
 * Print one calendar, not the whole page.
 *
 * window.print() prints everything on the page: the theme's header, menus,
 * sidebar and footer around the calendar (wordpress.org support). The Print
 * button instead marks the page, the calendar being printed, and everything
 * around that calendar; the print styles in frontend.css then take what is
 * around it out of the printout. The marks come off when printing is over,
 * so the browser's own Print command still prints the page as the theme
 * designed it.
 *
 * What surrounds the calendar is removed from the layout (display: none),
 * not just hidden: 1.5.0 used visibility, which keeps the space, and a long
 * theme page printed as a run of blank sheets after the calendar.
 */

export const PRINTING_CLASS = 'webcal-printing';
export const TARGET_CLASS = 'webcal-print-target';
export const HIDE_ATTR = 'data-webcal-print-hide';

/**
 * Mark every element beside the calendar and beside each of its ancestors,
 * up to <body>. The calendar, what is inside it and its ancestors are left
 * alone, so it keeps its place in the page's structure.
 *
 * @param {HTMLElement} root
 * @return {HTMLElement[]} What was marked, to unmark afterward.
 */
const markSurroundings = (root) => {
    const marked = [];
    let node = root;
    while (node && node.parentElement && node !== document.body) {
        Array.from(node.parentElement.children).forEach((sibling) => {
            if (sibling !== node && !sibling.hasAttribute(HIDE_ATTR)) {
                sibling.setAttribute(HIDE_ATTR, '');
                marked.push(sibling);
            }
        });
        node = node.parentElement;
    }
    return marked;
};

/**
 * @param {HTMLElement|null} root The calendar to print.
 */
export const printCalendar = (root) => {
    if (!root) {
        window.print();
        return;
    }

    const html = document.documentElement;
    let marked = [];
    const cleanUp = () => {
        html.classList.remove(PRINTING_CLASS);
        root.classList.remove(TARGET_CLASS);
        marked.forEach((el) => el.removeAttribute(HIDE_ATTR));
        marked = [];
        window.removeEventListener('afterprint', cleanUp);
    };

    html.classList.add(PRINTING_CLASS);
    root.classList.add(TARGET_CLASS);
    marked = markSurroundings(root);
    window.addEventListener('afterprint', cleanUp);

    try {
        window.print();
    } catch (e) {
        // Printing blocked (a sandboxed frame, say): leave the page as it was.
        cleanUp();
    }
};
