/**
 * WebCalendar AI Page admin scripts.
 *
 * @package WebCalendar
 */

/* global webcalAiPage */

/**
 * Copy text from an element to clipboard.
 *
 * @param {string} elementId The ID of the element to copy from.
 * @param {HTMLElement} btn The button that triggered the copy.
 */
function webcalCopyText( elementId, btn ) {
	var text = document.getElementById( elementId ).textContent;
	var done = function () {
		btn.textContent = webcalAiPage.copied;
		setTimeout( function () {
			btn.textContent = webcalAiPage.copy;
		}, 2000 );
	};
	if ( navigator.clipboard && window.isSecureContext ) {
		navigator.clipboard.writeText( text ).then( done );
	} else {
		var ta = document.createElement( 'textarea' );
		ta.value = text;
		ta.style.position = 'fixed';
		ta.style.opacity = '0';
		document.body.appendChild( ta );
		ta.select();
		document.execCommand( 'copy' );
		document.body.removeChild( ta );
		done();
	}
}

( function () {
	var btn = document.getElementById( 'webcal-mcp-test-btn' );
	if ( ! btn ) {
		return;
	}

	btn.addEventListener( 'click', function () {
		var resultDiv = document.getElementById( 'webcal-mcp-test-result' );
		var outputEl = document.getElementById( 'webcal-mcp-test-output' );
		btn.disabled = true;
		btn.textContent = webcalAiPage.running;
		var formData = new FormData();
		formData.append( 'action', 'webcal_mcp_test' );
		formData.append( '_ajax_nonce', webcalAiPage.nonce );
		fetch( webcalAiPage.ajaxUrl, {
			method: 'POST',
			body: formData,
			credentials: 'same-origin',
		} )
			.then( function ( r ) {
				return r.text().then( function ( text ) {
					try {
						return JSON.parse( text );
					} catch ( e ) {
						throw new Error(
							text.substring( 0, 500 ) || r.statusText
						);
					}
				} );
			} )
			.then( function ( data ) {
				outputEl.textContent = JSON.stringify(
					data.data || data,
					null,
					2
				);
				resultDiv.style.display = 'block';
			} )
			.catch( function ( err ) {
				outputEl.textContent = webcalAiPage.error + err.message;
				resultDiv.style.display = 'block';
			} )
			.finally( function () {
				btn.disabled = false;
				btn.textContent = webcalAiPage.runLabel;
			} );
	} );
} )();
