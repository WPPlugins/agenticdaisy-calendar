<?php

declare(strict_types=1);

namespace WebCalendar\WP\Admin;

defined( 'ABSPATH' ) || exit;

use WebCalendar\WP\TimezoneCheck;

/**
 * Handles the Remote Calendars admin page.
 */
class RemoteCalendars {

	/**
	 * Initialize the admin page.
	 */
	public function init(): void {
		add_action( 'admin_menu', [ $this, 'add_submenu_page' ] );
	}

	/**
	 * Add the submenu page.
	 */
	public function add_submenu_page(): void {
		if ( ! \webcal_feature_available( 'remote_calendars' ) ) {
			return;
		}

		add_submenu_page(
			'webcalendar',
			__( 'Remote Calendars', 'agenticdaisy-calendar' ),
			__( 'Remote Calendars', 'agenticdaisy-calendar' ),
			'webcal_can_import',
			'webcalendar-remote',
			[ $this, 'render_page' ]
		);
	}

	/**
	 * Render the page.
	 */
	public function render_page(): void {
		?>
		<div class="wrap">
			<h1><?php echo esc_html( get_admin_page_title() ); ?></h1>
			<?php
			// Sync runs the same import path, and repeats on every schedule,
			// so a fixed UTC offset keeps re-introducing the shift here.
			( new TimezoneCheck() )->render_notice();
			?>
			<div id="webcalendar-remote-root"></div>
		</div>
		<?php
	}
}
