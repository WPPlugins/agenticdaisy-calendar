/**
 * Custom webpack config extending @wordpress/scripts.
 *
 * Adds dedicated entry points for premium-only UI so each builds into its own
 * bundle (build/premium-*.js). Those built files are listed in the
 * @fs_premium_only header of the main plugin file, so Freemius strips them
 * from the auto-generated WordPress.org free build — the free bundle
 * (index.js / frontend.js) never contains premium React code.
 *
 * Premium entries depend on the main admin/frontend bundle at runtime (shared
 * React via @wordpress/element externals, the webcalApiSettings global, and
 * the apiFetch middleware it initializes), so they only render their component
 * into a container that the (also-stripped) premium PHP outputs.
 */
const path = require( 'path' );
const defaultConfig = require( '@wordpress/scripts/config/webpack.config' );

module.exports = {
	...defaultConfig,
	entry: {
		index: path.resolve( process.cwd(), 'src', 'index.js' ),
		frontend: path.resolve( process.cwd(), 'src', 'frontend.js' ),
		'premium-remote-calendars': path.resolve( process.cwd(), 'src', 'premium', 'remote-calendars.js' ),
		'premium-submissions': path.resolve( process.cwd(), 'src', 'premium', 'submissions.js' ),
		'premium-submit-event': path.resolve( process.cwd(), 'src', 'premium', 'submit-event.js' ),
		'premium-submit-block': path.resolve( process.cwd(), 'src', 'premium', 'submit-block.js' ),
		'premium-rsvp': path.resolve( process.cwd(), 'src', 'premium', 'rsvp.js' ),
	},
};
