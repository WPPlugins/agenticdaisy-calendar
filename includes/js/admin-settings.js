/**
 * WebCalendar Settings page admin scripts.
 *
 * @package WebCalendar
 */

/* global webcalSettings */

document.addEventListener( 'DOMContentLoaded', function () {
	var select = document.getElementById( 'webcal_map_provider' );
	var input = document.getElementById( 'webcal_google_maps_api_key' );
	var row = input ? input.closest( 'tr' ) : null;

	function toggle() {
		if ( row ) {
			row.style.display = select.value === 'google' ? '' : 'none';
		}
	}

	if ( select ) {
		select.addEventListener( 'change', toggle );
		toggle();
	}

	var form = select ? select.closest( 'form' ) : null;
	if ( form && select && input ) {
		form.addEventListener( 'submit', function ( e ) {
			if ( select.value === 'google' && input.value.trim() === '' ) {
				e.preventDefault();
				var existing = document.getElementById(
					'webcal-maps-key-error'
				);
				if ( existing ) {
					existing.remove();
				}
				var notice = document.createElement( 'div' );
				notice.id = 'webcal-maps-key-error';
				notice.className = 'notice notice-error';
				notice.innerHTML =
					'<p>' + webcalSettings.mapsKeyError + '</p>';
				var wrap = form.closest( '.wrap' );
				if ( wrap ) {
					wrap.querySelector( 'h1' ).insertAdjacentElement(
						'afterend',
						notice
					);
				}
				input.focus();
				window.scrollTo( { top: 0, behavior: 'smooth' } );
			}
		} );
	}
} );
