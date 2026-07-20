<?php
declare(strict_types=1);

namespace WebCalendar\WP\Admin;

defined( 'ABSPATH' ) || exit;

use WebCalendar\WP\TimezoneCheck;

/**
 * Handles the plugin settings page.
 */
class Settings {

	/**
	 * Initialize the settings page.
	 */
	public function init(): void {
		add_action( 'admin_menu', [ $this, 'add_menu_page' ] );
		add_action( 'admin_menu', [ $this, 'add_settings_submenu' ], 20 );
		add_action( 'admin_enqueue_scripts', [ $this, 'go_pro_new_tab_script' ] );
		add_action( 'admin_init', [ $this, 'register_settings' ] );
		add_action( 'admin_init', [ $this, 'handle_feed_token_regenerate' ] );
		add_action( 'admin_enqueue_scripts', [ $this, 'enqueue_assets' ] );
		add_action( 'update_option_webcal_single_event_pages', [ $this, 'flush_rewrite_on_setting_change' ], 10, 0 );
		add_action( 'add_option_webcal_single_event_pages', [ $this, 'flush_rewrite_on_setting_change' ], 10, 0 );
	}

	/**
	 * Flush rewrite rules when the single event pages setting changes.
	 */
	public function flush_rewrite_on_setting_change(): void {
		$value = get_option( 'webcal_single_event_pages', 'off' );
		if ( is_scalar( $value ) && (string) $value !== 'off' ) {
			$event_page = new \WebCalendar\WP\SingleEventPage();
			$event_page->add_rewrite_rules();
		}
		flush_rewrite_rules();
	}

	/**
	 * Enqueue admin assets.
	 */
	public function enqueue_assets( string $hook ): void {
		$allowed_hooks = [
			'toplevel_page_webcalendar',
			'webcalendar_page_webcalendar-categories',
			'webcalendar_page_webcalendar-remote',
			'webcalendar_page_webcalendar-holidays',
			'webcalendar_page_webcalendar-shared',
			'webcalendar_page_webcalendar-layers',
			'webcalendar_page_webcalendar-submissions',
		];
		if ( ! in_array( $hook, $allowed_hooks, true ) ) {
			return;
		}

		wp_enqueue_media();

		$asset_file = WEBCALENDAR_WP_PATH . 'build/index.asset.php';
		if ( ! file_exists( $asset_file ) ) {
			return;
		}

		$assets = require $asset_file;

		wp_enqueue_script(
			'webcalendar-admin',
			WEBCALENDAR_WP_URL . 'build/index.js',
			$assets['dependencies'],
			$assets['version'],
			true
		);

		// Build layer data for admin color matching (mirrors Plugin.php frontend logic)
		$layers_data = [];
		if ( is_user_logged_in() ) {
			$layer_service = \WebCalendar\WP\Container::get_instance()->get_layer_service();
			$layers        = $layer_service->getLayersForUser( wp_get_current_user()->user_login );
			foreach ( $layers as $layer ) {
				$layer_name    = $layer->layerUser();
				$wp_layer_user = get_user_by( 'login', $layer->layerUser() );
				if ( $wp_layer_user ) {
					$layer_name = $wp_layer_user->display_name;
				} else {
					$resource_repo = \WebCalendar\WP\Container::get_instance()->get_resource_repository();
					$resource      = $resource_repo->findByLogin( $layer->layerUser() );
					if ( $resource !== null ) {
						$layer_name = $resource->name();
					}
				}
				$layers_data[] = [
					'layerUser'      => $layer->layerUser(),
					'color'          => $layer->color(),
					'showDuplicates' => $layer->showDuplicates(),
					'name'           => $layer_name,
				];
			}
		}

		wp_localize_script(
			'webcalendar-admin',
			'webcalApiSettings',
			[
				'root'             => esc_url_raw( rest_url() ),
				'nonce'            => wp_create_nonce( 'wp_rest' ),
				'timeFormat'       => get_option( 'webcal_config_TIME_FORMAT', '12' ),
				'mapProvider'      => get_option( 'webcal_map_provider', 'osm' ),
				'googleMapsApiKey' => get_option( 'webcal_google_maps_api_key', '' ),
				'currentUser'      => wp_get_current_user()->user_login,
				'canEditOthers'    => current_user_can( 'webcal_can_edit_others' ),
				'layers'           => $layers_data,
				'features'         => [
					'conflict_detection'  => webcal_feature_available( 'conflict_detection' ),
					'remote_calendars'    => webcal_feature_available( 'remote_calendars' ),
					'email_notifications' => webcal_feature_available( 'email_notifications' ),
					'multi_user_filter'   => webcal_feature_available( 'multi_user_filter' ),
					'category_merge'      => webcal_feature_available( 'category_merge' ),
					'frontend_submission' => webcal_feature_available( 'frontend_submission' ),
				],
			]
		);

		wp_enqueue_style(
			'webcalendar-admin',
			WEBCALENDAR_WP_URL . 'build/index.css',
			[],
			$assets['version']
		);
	}

	/**
	 * Add the menu page.
	 */
	public function add_menu_page(): void {
		add_menu_page(
			__( 'WebCalendar', 'agenticdaisy-calendar' ),
			__( 'WebCalendar', 'agenticdaisy-calendar' ),
			'webcal_can_view_calendar',
			'webcalendar',
			[ $this, 'render_calendar_page' ],
			'dashicons-calendar-alt'
		);

		// Rename the auto-created first submenu item to "Calendar".
		add_submenu_page(
			'webcalendar',
			__( 'Calendar', 'agenticdaisy-calendar' ),
			__( 'Calendar', 'agenticdaisy-calendar' ),
			'webcal_can_view_calendar',
			'webcalendar',
			[ $this, 'render_calendar_page' ]
		);

		add_submenu_page(
			'webcalendar',
			__( 'Categories', 'agenticdaisy-calendar' ),
			__( 'Categories', 'agenticdaisy-calendar' ),
			'webcal_can_manage_categories',
			'webcalendar-categories',
			[ $this, 'render_categories_page' ]
		);

		// Submissions submenu with pending count badge
		if ( webcal_feature_available( 'frontend_submission' ) ) {
			$raw_opt = get_option( 'webcal_frontend_submission', 'no' );
			if ( is_scalar( $raw_opt ) && (string) $raw_opt === 'yes' ) {
				$count = \WebCalendar\WP\REST\SubmissionsController::get_pending_count();
				$badge = $count > 0
					? ' <span class="awaiting-mod count-' . $count . '"><span class="pending-count">' . $count . '</span></span>'
					: '';
				add_submenu_page(
					'webcalendar',
					__( 'Submissions', 'agenticdaisy-calendar' ),
					/* translators: %s: pending count badge HTML */
					sprintf( __( 'Submissions%s', 'agenticdaisy-calendar' ), $badge ),
					'webcal_can_approve',
					'webcalendar-submissions',
					[ $this, 'render_submissions_page' ]
				);
			}
		}
	}

	/**
	 * Add the Settings and Go Pro submenus at a later priority so they appear last.
	 */
	public function add_settings_submenu(): void {
		add_submenu_page(
			'webcalendar',
			__( 'Settings', 'agenticdaisy-calendar' ),
			__( 'Settings', 'agenticdaisy-calendar' ),
			'webcal_can_manage_settings',
			'webcalendar-settings',
			[ $this, 'render_settings_page' ]
		);

		// "Go Pro" link — opens the WebCalendar Pro page in a new tab.
		global $submenu;
		if ( isset( $submenu['webcalendar'] ) ) {
			$submenu['webcalendar'][] = [ // phpcs:ignore WordPress.WP.GlobalVariablesOverride.Prohibited -- intentional submenu registration
				'<span style="color:#f0c33c;">' . esc_html__( 'Go Pro', 'agenticdaisy-calendar' ) . '</span>',
				'webcal_can_view_calendar',
				'https://agenticdaisy.com/webcalendar/',
			];
		}
	}

	/**
	 * Set the "Go Pro" submenu link to open in a new tab via wp_add_inline_script().
	 *
	 * @param string $hook_suffix The current admin page hook suffix.
	 */
	public function go_pro_new_tab_script( string $hook_suffix = '' ): void {
		unset( $hook_suffix );
		$url = esc_url( 'https://agenticdaisy.com/webcalendar/' );
		$js  = 'document.querySelectorAll(\'#adminmenu a[href="' . $url . '"]\').forEach(function(a){a.target="_blank";a.rel="noopener noreferrer";});';
		wp_register_script( 'webcalendar-go-pro-tab', false, [], WEBCALENDAR_WP_VERSION, true ); // phpcs:ignore WordPress.WP.EnqueuedResourceParameters.NotInFooter
		wp_enqueue_script( 'webcalendar-go-pro-tab' );
		wp_add_inline_script( 'webcalendar-go-pro-tab', $js );
	}

	/**
	 * Render the full calendar page.
	 */
	public function render_calendar_page(): void {
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Calendar', 'agenticdaisy-calendar' ); ?></h1>
			<div id="webcalendar-admin-root"></div>
		</div>
		<?php
	}

	/**
	 * Render the submissions management page.
	 */
	public function render_submissions_page(): void {
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Event Submissions', 'agenticdaisy-calendar' ); ?></h1>
			<div id="webcalendar-submissions-root"></div>
		</div>
		<?php
	}

	/**
	 * Render the categories management page.
	 */
	public function render_categories_page(): void {
		?>
		<div class="wrap">
			<h1><?php esc_html_e( 'Categories', 'agenticdaisy-calendar' ); ?></h1>
			<div id="webcalendar-categories-root"></div>
		</div>
		<?php
	}

	/**
	 * Register plugin settings.
	 */
	public function register_settings(): void {
		register_setting(
			'webcalendar_settings',
			'webcal_config_TIME_FORMAT',
			[
				'type'              => 'string',
				'sanitize_callback' => 'sanitize_text_field',
				'default'           => '24',
			]
		);
		register_setting(
			'webcalendar_settings',
			'webcal_config_DATE_FORMAT',
			[
				'type'              => 'string',
				'sanitize_callback' => 'sanitize_text_field',
				'default'           => 'Ymd',
			]
		);
		register_setting(
			'webcalendar_settings',
			'webcal_single_event_pages',
			[
				'type'              => 'string',
				'sanitize_callback' => [ $this, 'sanitize_single_event_pages' ],
				'default'           => 'off',
			]
		);
		register_setting(
			'webcalendar_settings',
			'webcal_map_provider',
			[
				'type'              => 'string',
				'sanitize_callback' => [ $this, 'sanitize_map_provider' ],
				'default'           => 'osm',
			]
		);
		register_setting(
			'webcalendar_settings',
			'webcal_google_maps_api_key',
			[
				'type'              => 'string',
				'sanitize_callback' => [ $this, 'sanitize_google_maps_key' ],
				'default'           => '',
			]
		);
		register_setting(
			'webcalendar_settings',
			'webcal_import_max_events',
			[
				'type'              => 'integer',
				'sanitize_callback' => [ $this, 'sanitize_import_max_events' ],
				'default'           => 5000,
			]
		);
		register_setting(
			'webcalendar_settings',
			'webcal_delete_data_on_uninstall',
			[
				'type'              => 'string',
				'sanitize_callback' => 'sanitize_text_field',
				'default'           => 'no',
			]
		);
		register_setting(
			'webcalendar_settings',
			'webcal_frontend_submission',
			[
				'type'              => 'string',
				'sanitize_callback' => [ $this, 'sanitize_yes_no' ],
				'default'           => 'no',
			]
		);
		register_setting(
			'webcalendar_settings',
			'webcal_submission_requires_approval',
			[
				'type'              => 'string',
				'sanitize_callback' => [ $this, 'sanitize_yes_no' ],
				'default'           => 'yes',
			]
		);

		register_setting(
			'webcalendar_settings',
			'webcal_rate_limit',
			[
				'type'              => 'integer',
				'sanitize_callback' => 'absint',
				'default'           => 100,
			]
		);
		register_setting(
			'webcalendar_settings',
			'webcal_rate_limit_period',
			[
				'type'              => 'integer',
				'sanitize_callback' => 'absint',
				'default'           => 60,
			]
		);

		add_settings_section(
			'webcalendar_general',
			__( 'General Settings', 'agenticdaisy-calendar' ),
			[ $this, 'render_general_section' ],
			'webcalendar-settings'
		);

		add_settings_section(
			'webcalendar_maps',
			__( 'Maps', 'agenticdaisy-calendar' ),
			[ $this, 'render_maps_section' ],
			'webcalendar-settings'
		);

		add_settings_field(
			'webcal_time_format',
			__( 'Time Format', 'agenticdaisy-calendar' ),
			[ $this, 'render_time_format_field' ],
			'webcalendar-settings',
			'webcalendar_general'
		);

		add_settings_field(
			'webcal_date_format',
			__( 'Date Format', 'agenticdaisy-calendar' ),
			[ $this, 'render_date_format_field' ],
			'webcalendar-settings',
			'webcalendar_general'
		);

		add_settings_field(
			'webcal_single_event_pages',
			__( 'Single Event Pages', 'agenticdaisy-calendar' ),
			[ $this, 'render_single_event_pages_field' ],
			'webcalendar-settings',
			'webcalendar_general'
		);

		add_settings_field(
			'webcal_import_max_events',
			__( 'Import Event Limit', 'agenticdaisy-calendar' ),
			[ $this, 'render_import_max_events_field' ],
			'webcalendar-settings',
			'webcalendar_general'
		);

		add_settings_field(
			'webcal_rate_limit',
			__( 'API Rate Limit', 'agenticdaisy-calendar' ),
			[ $this, 'render_rate_limit_field' ],
			'webcalendar-settings',
			'webcalendar_general'
		);

		add_settings_field(
			'webcal_delete_data_on_uninstall',
			__( 'Delete Data on Uninstall', 'agenticdaisy-calendar' ),
			[ $this, 'render_delete_data_field' ],
			'webcalendar-settings',
			'webcalendar_general'
		);

		add_settings_section(
			'webcalendar_submission',
			__( 'Frontend Event Submission', 'agenticdaisy-calendar' ),
			[ $this, 'render_submission_section' ],
			'webcalendar-settings'
		);

		add_settings_field(
			'webcal_frontend_submission',
			__( 'Enable Frontend Submission', 'agenticdaisy-calendar' ),
			[ $this, 'render_frontend_submission_field' ],
			'webcalendar-settings',
			'webcalendar_submission'
		);

		add_settings_field(
			'webcal_submission_requires_approval',
			__( 'Require Approval', 'agenticdaisy-calendar' ),
			[ $this, 'render_submission_approval_field' ],
			'webcalendar-settings',
			'webcalendar_submission'
		);

		add_settings_field(
			'webcal_map_provider',
			__( 'Map Provider', 'agenticdaisy-calendar' ),
			[ $this, 'render_map_provider_field' ],
			'webcalendar-settings',
			'webcalendar_maps'
		);

		add_settings_field(
			'webcal_google_maps_api_key',
			__( 'Google Maps API Key', 'agenticdaisy-calendar' ),
			[ $this, 'render_google_maps_key_field' ],
			'webcalendar-settings',
			'webcalendar_maps'
		);

		add_settings_section(
			'webcalendar_feed',
			__( 'iCal Subscription Feed', 'agenticdaisy-calendar' ),
			[ $this, 'render_feed_section' ],
			'webcalendar-settings'
		);

		add_settings_field(
			'webcal_feed_urls',
			__( 'Feed URLs', 'agenticdaisy-calendar' ),
			[ $this, 'render_feed_urls_field' ],
			'webcalendar-settings',
			'webcalendar_feed'
		);

		add_settings_section(
			'webcalendar_system_info',
			__( 'System Info', 'agenticdaisy-calendar' ),
			[ $this, 'render_system_info_section' ],
			'webcalendar-settings'
		);
	}

	/**
	 * Render general section description.
	 */
	public function render_general_section(): void {
		echo '<p>' . esc_html__( 'Configure basic calendar behavior.', 'agenticdaisy-calendar' ) . '</p>';

		// The timezone itself lives in WordPress General Settings, but its effect
		// on stored event times is a calendar concern, so surface it here too.
		( new TimezoneCheck() )->render_notice();
	}

	/**
	 * Render maps section description.
	 */
	public function render_maps_section(): void {
		echo '<p>' . esc_html__( 'Configure how event location maps are displayed on single event pages and calendar popups.', 'agenticdaisy-calendar' ) . '</p>';
	}

	/**
	 * Render the map provider dropdown.
	 */
	public function render_map_provider_field(): void {
		$value = get_option( 'webcal_map_provider', 'osm' );
		$value = is_scalar( $value ) ? (string) $value : 'osm';
		?>
		<select name="webcal_map_provider" id="webcal_map_provider">
			<option value="osm" <?php selected( $value, 'osm' ); ?>>
				<?php esc_html_e( 'OpenStreetMap (free, no API key required)', 'agenticdaisy-calendar' ); ?>
			</option>
			<option value="google" <?php selected( $value, 'google' ); ?>>
				<?php esc_html_e( 'Google Maps (requires API key)', 'agenticdaisy-calendar' ); ?>
			</option>
		</select>
		<p class="description">
			<?php esc_html_e( 'Choose which map service to embed on event pages. OpenStreetMap works out of the box with no configuration.', 'agenticdaisy-calendar' ); ?>
		</p>
		<?php
		wp_enqueue_script(
			'webcal-admin-settings',
			WEBCALENDAR_WP_URL . 'includes/js/admin-settings.js',
			[],
			WEBCALENDAR_WP_VERSION,
			true
		);
		wp_localize_script(
			'webcal-admin-settings',
			'webcalSettings',
			[
				'mapsKeyError' => __( 'Please enter a Google Maps API key, or switch to OpenStreetMap.', 'agenticdaisy-calendar' ),
			]
		);
	}

	/**
	 * Render Google Maps API key field.
	 */
	public function render_google_maps_key_field(): void {
		$raw_val = get_option( 'webcal_google_maps_api_key', '' );
		$value   = is_scalar( $raw_val ) ? (string) $raw_val : '';
		?>
		<input type="text" name="webcal_google_maps_api_key" id="webcal_google_maps_api_key"
			value="<?php echo esc_attr( $value ); ?>" class="regular-text"
			placeholder="<?php esc_attr_e( 'AIza...', 'agenticdaisy-calendar' ); ?>">
		<p class="description">
			<?php
			printf(
				/* translators: %s: URL to Google Cloud Console */
				esc_html__( 'Enter your Google Maps Embed API key. Get one at %s. Restrict the key to the Maps Embed API and your site\'s domain for security.', 'agenticdaisy-calendar' ),
				'<a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer">Google Cloud Console</a>'
			);
			?>
		</p>
		<?php
	}

	/**
	 * Sanitize map provider setting.
	 *
	 * @param mixed $value The submitted value.
	 * @return string
	 */
	public function sanitize_map_provider( $value ): string {
		$value = is_scalar( $value ) ? (string) $value : 'osm';
		return in_array( $value, [ 'osm', 'google' ], true ) ? $value : 'osm';
	}

	/**
	 * Sanitize Google Maps API key with conditional validation.
	 *
	 * When the map provider is set to 'google', the API key is required.
	 * If missing, an error is added and the provider falls back to 'osm'.
	 *
	 * @param mixed $value The submitted value.
	 * @return string
	 */
	public function sanitize_google_maps_key( $value ): string {
		$value = sanitize_text_field( is_scalar( $value ) ? (string) $value : '' );

		// Nonce verified by options.php before sanitize callbacks fire.
		// phpcs:disable WordPress.Security.NonceVerification.Missing -- Settings API nonce handled by options.php
		$provider = isset( $_POST['webcal_map_provider'] ) && is_string( $_POST['webcal_map_provider'] )
			? sanitize_text_field( wp_unslash( $_POST['webcal_map_provider'] ) )
			: 'osm';
		// phpcs:enable WordPress.Security.NonceVerification.Missing

		if ( $provider === 'google' && $value === '' ) {
			add_settings_error(
				'webcal_google_maps_api_key',
				'webcal_maps_key_required',
				__( 'A Google Maps API key is required when Google Maps is selected as the map provider. The map provider has been reset to OpenStreetMap.', 'agenticdaisy-calendar' ),
				'error'
			);
			update_option( 'webcal_map_provider', 'osm' );
		}

		return $value;
	}

	/**
	 * Render import max events field.
	 */
	public function render_import_max_events_field(): void {
		$raw_val = get_option( 'webcal_import_max_events', 5000 );
		$value   = is_scalar( $raw_val ) ? (int) $raw_val : 5000;
		?>
		<input type="number" name="webcal_import_max_events" value="<?php echo esc_attr( (string) $value ); ?>" min="100" max="50000" step="100" class="small-text">
		<p class="description"><?php esc_html_e( 'Maximum number of events allowed per ICS file import (100–50,000).', 'agenticdaisy-calendar' ); ?></p>
		<?php
	}

	/**
	 * Sanitize the import max events setting.
	 *
	 * @param mixed $value Raw input.
	 * @return int Clamped between 100 and 50000.
	 */
	public function sanitize_import_max_events( $value ): int {
		$value = is_scalar( $value ) ? (int) $value : 5000;
		return max( 100, min( 50000, $value ) );
	}

	/**
	 * Render rate limit field.
	 */
	public function render_rate_limit_field(): void {
		$raw_limit  = get_option( 'webcal_rate_limit', 100 );
		$limit      = is_scalar( $raw_limit ) ? (int) $raw_limit : 100;
		$raw_period = get_option( 'webcal_rate_limit_period', 60 );
		$period     = is_scalar( $raw_period ) ? (int) $raw_period : 60;
		?>
		<input type="number" name="webcal_rate_limit" value="<?php echo esc_attr( (string) $limit ); ?>" min="10" max="10000" step="10" class="small-text">
		<?php esc_html_e( 'requests per', 'agenticdaisy-calendar' ); ?>
		<input type="number" name="webcal_rate_limit_period" value="<?php echo esc_attr( (string) $period ); ?>" min="10" max="3600" step="10" class="small-text">
		<?php esc_html_e( 'seconds', 'agenticdaisy-calendar' ); ?>
		<p class="description"><?php esc_html_e( 'Maximum REST API requests per client. Set higher for API-heavy integrations.', 'agenticdaisy-calendar' ); ?></p>
		<?php
	}

	/**
	 * Render delete data field.
	 */
	public function render_delete_data_field(): void {
		$value = get_option( 'webcal_delete_data_on_uninstall', 'no' );
		?>
		<input type="checkbox" name="webcal_delete_data_on_uninstall" value="yes" <?php checked( $value, 'yes' ); ?>>
		<p class="description"><?php esc_html_e( 'Check this to delete all calendar data when the plugin is uninstalled.', 'agenticdaisy-calendar' ); ?></p>
		<?php
	}

	/**
	 * Render submission section description.
	 */
	public function render_submission_section(): void {
		$available = webcal_feature_available( 'frontend_submission' );
		if ( ! $available ) {
			echo '<p>' . esc_html__( 'Allow visitors to submit events from the frontend. Requires Business plan or higher.', 'agenticdaisy-calendar' ) . '</p>';
			return;
		}
		echo '<p>' . esc_html__( 'Allow logged-in users to submit events from the frontend using the [webcalendar-submit] shortcode or Submit Event block.', 'agenticdaisy-calendar' ) . '</p>';
	}

	/**
	 * Render the frontend submission enable checkbox.
	 */
	public function render_frontend_submission_field(): void {
		$available = webcal_feature_available( 'frontend_submission' );
		$raw_val   = get_option( 'webcal_frontend_submission', 'no' );
		$checked   = is_scalar( $raw_val ) && (string) $raw_val === 'yes';
		?>
		<input type="checkbox" name="webcal_frontend_submission" value="yes" <?php checked( $checked ); ?> <?php disabled( ! $available ); ?>>
		<p class="description">
			<?php if ( $available ) : ?>
				<?php esc_html_e( 'Allow logged-in users with the "Submit" capability to submit events for review.', 'agenticdaisy-calendar' ); ?>
			<?php else : ?>
				<?php esc_html_e( 'This feature requires the Business plan or higher.', 'agenticdaisy-calendar' ); ?>
			<?php endif; ?>
		</p>
		<?php
	}

	/**
	 * Render the submission approval checkbox.
	 */
	public function render_submission_approval_field(): void {
		$available = webcal_feature_available( 'frontend_submission' );
		$raw_val   = get_option( 'webcal_submission_requires_approval', 'yes' );
		$checked   = is_scalar( $raw_val ) && (string) $raw_val === 'yes';
		?>
		<input type="checkbox" name="webcal_submission_requires_approval" value="yes" <?php checked( $checked ); ?> <?php disabled( ! $available ); ?>>
		<p class="description"><?php esc_html_e( 'When enabled, submitted events require admin approval before appearing on the calendar. When disabled, events are published immediately.', 'agenticdaisy-calendar' ); ?></p>
		<?php
	}

	/**
	 * Sanitize a yes/no setting value.
	 *
	 * @param mixed $value Raw input.
	 * @return string 'yes' or 'no'.
	 */
	public function sanitize_yes_no( $value ): string {
		return ( is_scalar( $value ) && (string) $value === 'yes' ) ? 'yes' : 'no';
	}

	/**
	 * Render single event pages field.
	 */
	public function render_single_event_pages_field(): void {
		$raw_val = get_option( 'webcal_single_event_pages', 'off' );
		$value   = is_scalar( $raw_val ) ? (string) $raw_val : 'off';
		?>
		<select name="webcal_single_event_pages">
			<option value="off" <?php selected( $value, 'off' ); ?>><?php esc_html_e( 'Off', 'agenticdaisy-calendar' ); ?></option>
			<option value="public" <?php selected( $value, 'public' ); ?>><?php esc_html_e( 'Public events only', 'agenticdaisy-calendar' ); ?></option>
			<option value="all" <?php selected( $value, 'all' ); ?>><?php esc_html_e( 'All events', 'agenticdaisy-calendar' ); ?></option>
		</select>
		<p class="description"><?php esc_html_e( 'Generate SEO-friendly permalink pages for events. "Off" is recommended for personal calendars.', 'agenticdaisy-calendar' ); ?></p>
		<?php
	}

	/**
	 * Sanitize the single event pages setting to an allowed value.
	 *
	 * @param mixed $value Raw input.
	 * @return string 'off', 'public', or 'all'.
	 */
	public function sanitize_single_event_pages( $value ): string {
		$value = is_scalar( $value ) ? (string) $value : 'off';
		return in_array( $value, [ 'off', 'public', 'all' ], true ) ? $value : 'off';
	}

	/**
	 * Render time format field.
	 */
	public function render_time_format_field(): void {
		$raw_val = get_option( 'webcal_config_TIME_FORMAT', '24' );
		$value   = is_scalar( $raw_val ) ? (string) $raw_val : '24';
		?>
		<select name="webcal_config_TIME_FORMAT">
			<option value="12" <?php selected( $value, '12' ); ?>><?php esc_html_e( '12-hour (1:00 PM)', 'agenticdaisy-calendar' ); ?></option>
			<option value="24" <?php selected( $value, '24' ); ?>><?php esc_html_e( '24-hour (13:00)', 'agenticdaisy-calendar' ); ?></option>
		</select>
		<?php
	}

	/**
	 * Render date format field.
	 */
	public function render_date_format_field(): void {
		$raw_val = get_option( 'webcal_config_DATE_FORMAT', 'Ymd' );
		$value   = is_scalar( $raw_val ) ? (string) $raw_val : 'Ymd';
		?>
		<input type="text" name="webcal_config_DATE_FORMAT" value="<?php echo esc_attr( $value ); ?>" class="regular-text">
		<p class="description"><?php esc_html_e( 'Standard PHP date format (e.g., Ymd, m/d/Y).', 'agenticdaisy-calendar' ); ?></p>
		<?php
	}

	/**
	 * Render the settings page.
	 */
	public function render_settings_page(): void {
		?>
		<div class="wrap">
			<h1><?php echo esc_html( get_admin_page_title() ); ?></h1>
			<?php
			settings_errors( 'webcal_google_maps_api_key' );
			// phpcs:disable WordPress.Security.NonceVerification.Recommended -- read-only display flag, no state change
			$regen_val = isset( $_GET['webcal_token_regenerated'] ) && is_string( $_GET['webcal_token_regenerated'] )
				? sanitize_text_field( wp_unslash( $_GET['webcal_token_regenerated'] ) )
				: '';
			// phpcs:enable WordPress.Security.NonceVerification.Recommended
			if ( $regen_val === '1' ) {
				?>
				<div class="notice notice-success is-dismissible">
					<p><?php esc_html_e( 'Feed token regenerated successfully. Update the personal URL in your calendar app.', 'agenticdaisy-calendar' ); ?></p>
				</div>
				<?php
			}
			$this->render_status_panel();
			?>
			<form action="options.php" method="post">
				<?php
				settings_fields( 'webcalendar_settings' );
				do_settings_sections( 'webcalendar-settings' );
				submit_button();
				?>
			</form>
		</div>
		<?php
	}

	/**
	 * Render the calendar status panel at the top of the settings page.
	 */
	public function render_status_panel(): void {
		global $wpdb;

		if ( ! $wpdb instanceof \wpdb ) {
			return;
		}

		// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$event_count    = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i', $wpdb->prefix . 'webcal_entry' ) );
		$category_count = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i', $wpdb->prefix . 'webcal_categories' ) );
		$user_count     = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(DISTINCT cal_login) FROM %i', $wpdb->prefix . 'webcal_entry_user' ) );
		// Only count rows that are actual remote subscriptions (have a URL).
		// webcal_nonuser_cals also holds internal shared/team calendars with
		// cal_url = NULL, which would otherwise inflate the count and not
		// match the Remote Calendars admin page (which filters the same way).
		/** @psalm-suppress TooManyArguments -- wpdb::prepare is variadic at runtime; Psalm's WP stub has the legacy 2-arg signature */
		$remote_count   = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i WHERE cal_url IS NOT NULL AND cal_url <> %s', $wpdb->prefix . 'webcal_nonuser_cals', '' ) );
		// phpcs:enable

		$next_sync     = wp_next_scheduled( 'webcal_sync_remote_calendars' );
		$last_sync_raw = get_option( 'webcal_last_sync_time', '' );
		$last_sync     = is_string( $last_sync_raw ) ? $last_sync_raw : '';

		?>
		<div class="webcal-status-panel" style="display:flex;flex-wrap:wrap;gap:12px;margin:20px 0;">
			<?php
			$this->render_status_card(
				__( 'Total Events', 'agenticdaisy-calendar' ),
				number_format_i18n( $event_count ),
				'calendar-alt'
			);
			$this->render_status_card(
				__( 'Categories', 'agenticdaisy-calendar' ),
				number_format_i18n( $category_count ),
				'category'
			);
			$this->render_status_card(
				__( 'Active Users', 'agenticdaisy-calendar' ),
				number_format_i18n( $user_count ),
				'groups'
			);
			$this->render_status_card(
				__( 'Remote Calendars', 'agenticdaisy-calendar' ),
				number_format_i18n( $remote_count ),
				'update'
			);

			if ( $remote_count > 0 ) {
				if ( ! empty( $last_sync ) ) {
					$sync_label   = __( 'Last Sync', 'agenticdaisy-calendar' );
					$sync_display = sprintf(
						/* translators: %s is a human-readable time difference like "2 hours ago". */
						__( '%s ago', 'agenticdaisy-calendar' ),
						human_time_diff( intval( $last_sync ), time() )
					);
				} elseif ( $next_sync !== false ) {
					$sync_label   = __( 'Next Sync', 'agenticdaisy-calendar' );
					$sync_display = sprintf(
						/* translators: %s is a human-readable time until next sync like "45 minutes". */
						__( 'in %s', 'agenticdaisy-calendar' ),
						human_time_diff( time(), $next_sync )
					);
				} else {
					$sync_label   = __( 'Sync', 'agenticdaisy-calendar' );
					$sync_display = __( 'Not scheduled', 'agenticdaisy-calendar' );
				}
				$this->render_status_card( $sync_label, $sync_display, 'clock' );
			}
			?>
		</div>
		<?php
	}

	/**
	 * Render a single status card.
	 *
	 * @param string $label  The card label.
	 * @param string $value  The card value.
	 * @param string $icon   Dashicon name (without dashicons- prefix).
	 */
	private function render_status_card( string $label, string $value, string $icon ): void {
		?>
		<div style="background:#fff;border:1px solid #c3c4c7;border-radius:4px;padding:16px 24px;min-width:140px;text-align:center;">
			<div style="margin-bottom:8px;">
				<span class="dashicons dashicons-<?php echo esc_attr( $icon ); ?>" style="font-size:24px;width:24px;height:24px;color:#2271b1;"></span>
			</div>
			<div style="font-size:28px;font-weight:600;color:#1d2327;line-height:1.2;">
				<?php echo esc_html( $value ); ?>
			</div>
			<div style="font-size:13px;color:#646970;margin-top:4px;">
				<?php echo esc_html( $label ); ?>
			</div>
		</div>
		<?php
	}

	/**
	 * Render feed section description.
	 */
	public function render_feed_section(): void {
		echo '<p>' . esc_html__( 'Subscribe to your calendar from external apps like Google Calendar, Apple Calendar, or Outlook.', 'agenticdaisy-calendar' ) . '</p>';
	}

	/**
	 * Render the system info section showing dependency versions.
	 */
	public function render_system_info_section(): void {
		$health = new SiteHealth();
		$fields = $health->get_version_fields();
		echo '<table class="widefat striped" style="max-width:500px;">';
		echo '<tbody>';
		foreach ( $fields as $field ) {
			echo '<tr>';
			echo '<td><strong>' . esc_html( $field['label'] ) . '</strong></td>';
			echo '<td><code>' . esc_html( $field['value'] ) . '</code></td>';
			echo '</tr>';
		}
		echo '</tbody>';
		echo '</table>';
	}

	/**
	 * Render the feed URLs field with public/personal URLs and regenerate button.
	 */
	public function render_feed_urls_field(): void {
		$public_url = rest_url( 'webcal/v1/feed' );

		$token_manager = new \WebCalendar\WP\FeedTokenManager();
		$user_id       = get_current_user_id();
		$token         = $token_manager->get_token( $user_id );
		$personal_url  = add_query_arg( 'token', $token, $public_url );

		$webcal_public   = preg_replace( '/^https?:/', 'webcal:', $public_url );
		$webcal_personal = preg_replace( '/^https?:/', 'webcal:', $personal_url );
		?>
		<table class="form-table" role="presentation" style="margin:0;">
			<tr>
				<th scope="row" style="padding-left:0;"><?php esc_html_e( 'Public Feed (public events only)', 'agenticdaisy-calendar' ); ?></th>
				<td>
					<input type="text" readonly class="large-text code" value="<?php echo esc_attr( (string) $public_url ); ?>" onclick="this.select();">
					<p class="description">
						<a href="<?php echo esc_url( (string) $webcal_public ); ?>"><?php esc_html_e( 'Subscribe with webcal://', 'agenticdaisy-calendar' ); ?></a>
					</p>
				</td>
			</tr>
			<tr>
				<th scope="row" style="padding-left:0;"><?php esc_html_e( 'Personal Feed (includes your private events)', 'agenticdaisy-calendar' ); ?></th>
				<td>
					<input type="text" readonly class="large-text code" value="<?php echo esc_attr( (string) $personal_url ); ?>" onclick="this.select();">
					<p class="description">
						<a href="<?php echo esc_url( (string) $webcal_personal ); ?>"><?php esc_html_e( 'Subscribe with webcal://', 'agenticdaisy-calendar' ); ?></a>
						&mdash; <?php esc_html_e( 'Keep this URL private. Anyone with it can see your private events.', 'agenticdaisy-calendar' ); ?>
					</p>
				</td>
			</tr>
			<tr>
				<td colspan="2" style="padding-left:0;">
					<?php
					$regenerate_url = wp_nonce_url(
						admin_url( 'admin.php?page=webcalendar-settings&webcal_regenerate_feed_token=1' ),
						'webcal_regenerate_feed_token',
						'webcal_feed_token_nonce'
					);
					?>
					<a href="<?php echo esc_url( $regenerate_url ); ?>" class="button" onclick="return confirm('<?php echo esc_js( __( 'Regenerate token? External apps using the old personal URL will stop working.', 'agenticdaisy-calendar' ) ); ?>');">
						<?php esc_html_e( 'Regenerate Token', 'agenticdaisy-calendar' ); ?>
					</a>
				</td>
			</tr>
		</table>
		<?php
	}

	/**
	 * Handle feed token regeneration via GET link.
	 */
	public function handle_feed_token_regenerate(): void {
		if ( ! isset( $_GET['webcal_regenerate_feed_token'] ) ) { // phpcs:ignore WordPress.Security.ValidatedSanitizedInput -- only checking isset
			return;
		}

		// phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized,WordPress.Security.ValidatedSanitizedInput.MissingUnslash -- sanitized + unslashed below after type check
		$nonce_raw = $_GET['webcal_feed_token_nonce'] ?? null;
		if ( ! is_string( $nonce_raw )
			|| ! wp_verify_nonce( sanitize_text_field( wp_unslash( $nonce_raw ) ), 'webcal_regenerate_feed_token' )
		) {
			return;
		}

		$user_id = get_current_user_id();
		if ( $user_id === 0 ) {
			return;
		}

		$token_manager = new \WebCalendar\WP\FeedTokenManager();
		$token_manager->regenerate_token( $user_id );

		$redirect_url = add_query_arg(
			'webcal_token_regenerated',
			'1',
			admin_url( 'admin.php?page=webcalendar-settings' )
		);
		wp_safe_redirect( (string) $redirect_url );
		exit;
	}
}
