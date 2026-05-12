<?php

declare(strict_types=1);

namespace WebCalendar\WP\Admin;

defined( 'ABSPATH' ) || exit;

/**
 * Handles the Holidays management admin page.
 */
class Holidays {

	/**
	 * Initialize the holidays page.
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
			__( 'Global Holidays', 'agenticdaisy-calendar' ),
			__( 'Holidays', 'agenticdaisy-calendar' ),
			'webcal_can_manage_holidays',
			'webcalendar-holidays',
			[ $this, 'render_page' ]
		);
	}

	/**
	 * Render the holidays management page.
	 */
	public function render_page(): void {
		?>
		<div class="wrap">
			<h1><?php echo esc_html( get_admin_page_title() ); ?></h1>
			<div id="webcalendar-holidays-admin-root"></div>
		</div>
		<?php
	}
}
