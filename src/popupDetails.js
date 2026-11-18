/**
 * The people and state rows of Toast UI's event popup.
 *
 * Toast UI draws a people row for any attendees array, even an empty one,
 * and a "Busy" row for any event without a state. This plugin tracks no
 * busy/free time, so the state is always left empty, and participants are
 * shown by the names the REST API sends (participant_names), never by
 * login. Shared by the public calendar and the admin calendar.
 *
 * @param {{ participant_names?: string[] }} event Event from the REST API.
 * @returns {{ attendees: string[]|null, state: string }}
 */
export const popupDetails = (event) => {
    const names = Array.isArray(event.participant_names) ? event.participant_names : [];
    return {
        attendees: names.length > 0 ? names : null,
        state: '',
    };
};
