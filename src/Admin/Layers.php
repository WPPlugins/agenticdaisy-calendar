<?php
declare(strict_types=1);

namespace WebCalendar\WP\Admin;

defined( 'ABSPATH' ) || exit;

/**
 * Handles the "My Subscriptions" admin page for layer management.
 */
class Layers {

	/**
	 * Initialize the layers page.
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
			__( 'My Subscriptions', 'agenticdaisy-calendar' ),
			__( 'My Subscriptions', 'agenticdaisy-calendar' ),
			'webcal_can_manage_layers',
			'webcalendar-layers',
			[ $this, 'render_page' ]
		);
	}

	/**
	 * Render the subscriptions page.
	 */
	public function render_page(): void {
		?>
	<div class="wrap">
		<h1><?php echo esc_html( get_admin_page_title() ); ?></h1>
		<div id="webcalendar-layers-root"></div>
	</div>
		<?php
	}
}
