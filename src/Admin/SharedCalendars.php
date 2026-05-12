<?php
declare(strict_types=1);

namespace WebCalendar\WP\Admin;

defined( 'ABSPATH' ) || exit;

/**
 * Handles the Shared Calendars management admin page.
 */
class SharedCalendars {

	/**
	 * Initialize the shared calendars page.
	 */
	public function init(): void {
		add_action( 'admin_menu', [ $this, 'add_submenu_page' ] );
	}

	/**
	 * Add the submenu page.
	 */
	public function add_submenu_page(): void {
		add_submenu_page(
			'webcalendar',
			__( 'Shared Calendars', 'agenticdaisy-calendar' ),
			__( 'Shared Calendars', 'agenticdaisy-calendar' ),
			'webcal_can_manage_shared_calendars',
			'webcalendar-shared',
			[ $this, 'render_page' ]
		);
	}

	/**
	 * Render the shared calendars management page.
	 */
	public function render_page(): void {
		?>
	<div class="wrap">
		<h1><?php echo esc_html( get_admin_page_title() ); ?></h1>
		<div id="webcalendar-shared-calendars-root"></div>
	</div>
		<?php
	}
}
