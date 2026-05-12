/**
 * WebCalendar Import page admin scripts.
 *
 * @package WebCalendar
 */

( function () {
	var form = document.getElementById( 'webcal-import-form' );
	if ( ! form ) {
		return;
	}

	form.addEventListener( 'submit', function () {
		var fileInput = document.getElementById( 'ical_file' );
		if ( ! fileInput.value ) {
			return;
		}
		document.getElementById( 'webcal-import-spinner' ).style.display =
			'block';
		form.querySelector( '.button-primary' ).disabled = true;
	} );
} )();
