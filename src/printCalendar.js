/**
 * Print one calendar, not the whole page.
 *
 * window.print() prints everything on the page: the theme's header, menus,
 * sidebar and footer around the calendar (wordpress.org support). The Print
 * button instead marks the page and the calendar being printed; the print
 * styles in frontend.css then hide everything else and lay that calendar out
 * from the top of the sheet. The marks come off when printing is over, so the
 * browser's own Print command still prints the page as the theme designed it.
 */

export const PRINTING_CLASS = 'webcal-printing';
export const TARGET_CLASS = 'webcal-print-target';

/**
 * @param {HTMLElement|null} root The calendar to print.
 */
export const printCalendar = (root) => {
    if (!root) {
        window.print();
        return;
    }

    const html = document.documentElement;
    const cleanUp = () => {
        html.classList.remove(PRINTING_CLASS);
        root.classList.remove(TARGET_CLASS);
        window.removeEventListener('afterprint', cleanUp);
    };

    html.classList.add(PRINTING_CLASS);
    root.classList.add(TARGET_CLASS);
    window.addEventListener('afterprint', cleanUp);

    try {
        window.print();
    } catch (e) {
        // Printing blocked (a sandboxed frame, say): leave the page as it was.
        cleanUp();
    }
};
