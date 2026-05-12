<?php
declare(strict_types=1);

namespace WebCalendar\WP\Admin;

use WebCalendar\WP\Container;
use WebCalendar\Core\Domain\ValueObject\UserPreference;

defined( 'ABSPATH' ) || exit;

/**
 * Adds WebCalendar preferences to the WordPress user profile page.
 */
class ProfilePreferences {

	/**
	 * Register hooks for displaying and saving user preferences.
	 */
	public function init(): void {
		add_action( 'show_user_profile', [ $this, 'render_fields' ] );
		add_action( 'edit_user_profile', [ $this, 'render_fields' ] );
		add_action( 'personal_options_update', [ $this, 'save_fields' ] );
		add_action( 'edit_user_profile_update', [ $this, 'save_fields' ] );
	}

	/**
	 * Render the preference fields on the profile page.
	 *
	 * @param \WP_User $user The user being edited.
	 */
	public function render_fields( \WP_User $user ): void {
		// Only show for users who can view the calendar
		if ( ! user_can( $user, 'webcal_can_view' ) ) {
			return;
		}

		$prefs = $this->get_prefs_map( $user->user_login );

		?>
		<h2><?php esc_html_e( 'WebCalendar Preferences', 'agenticdaisy-calendar' ); ?></h2>
		<table class="form-table" role="presentation">
			<tr>
				<th><label for="webcal_default_access"><?php esc_html_e( 'Default Event Visibility', 'agenticdaisy-calendar' ); ?></label></th>
				<td>
					<select name="webcal_default_access" id="webcal_default_access">
						<option value="P" <?php selected( $prefs['default_access'], 'P' ); ?>><?php esc_html_e( 'Public', 'agenticdaisy-calendar' ); ?></option>
						<option value="C" <?php selected( $prefs['default_access'], 'C' ); ?>><?php esc_html_e( 'Confidential', 'agenticdaisy-calendar' ); ?></option>
						<option value="R" <?php selected( $prefs['default_access'], 'R' ); ?>><?php esc_html_e( 'Private', 'agenticdaisy-calendar' ); ?></option>
					</select>
					<p class="description"><?php esc_html_e( 'The default visibility for new events you create.', 'agenticdaisy-calendar' ); ?></p>
				</td>
			</tr>
			<tr>
				<th><label for="webcal_single_event_pages"><?php esc_html_e( 'Single Event Pages', 'agenticdaisy-calendar' ); ?></label></th>
				<td>
					<select name="webcal_single_event_pages" id="webcal_single_event_pages">
						<option value="on" <?php selected( $prefs['single_event_pages'], 'on' ); ?>><?php esc_html_e( 'Enabled', 'agenticdaisy-calendar' ); ?></option>
						<option value="off" <?php selected( $prefs['single_event_pages'], 'off' ); ?>><?php esc_html_e( 'Disabled', 'agenticdaisy-calendar' ); ?></option>
					</select>
					<p class="description"><?php esc_html_e( 'When disabled, your events will not have individual event pages or appear in search engine results.', 'agenticdaisy-calendar' ); ?></p>
				</td>
			</tr>
		</table>
		<?php
	}

	/**
	 * Save the preference fields from the profile page.
	 *
	 * @param int $user_id The user ID being saved.
	 */
	public function save_fields( int $user_id ): void {
		if ( ! current_user_can( 'edit_user', $user_id ) ) {
			return;
		}

		// Nonce verified by WordPress core before personal_options_update / edit_user_profile_update fires.
		check_admin_referer( 'update-user_' . $user_id );

		$user = get_userdata( $user_id );
		if ( ! $user ) {
			return;
		}

		$user_repo = Container::get_instance()->get_user_repository();

		// Save default_access
		$access = isset( $_POST['webcal_default_access'] ) && is_string( $_POST['webcal_default_access'] )
			? sanitize_text_field( wp_unslash( $_POST['webcal_default_access'] ) )
			: 'P';
		if ( in_array( $access, [ 'P', 'C', 'R' ], true ) ) {
			$user_repo->savePreference( $user->user_login, new UserPreference( 'default_access', $access ) );
		}

		// Save single_event_pages
		$sep = isset( $_POST['webcal_single_event_pages'] ) && is_string( $_POST['webcal_single_event_pages'] )
			? sanitize_text_field( wp_unslash( $_POST['webcal_single_event_pages'] ) )
			: 'on';
		if ( in_array( $sep, [ 'on', 'off' ], true ) ) {
			$user_repo->savePreference( $user->user_login, new UserPreference( 'single_event_pages', $sep ) );
		}
	}

	/**
	 * Get the current preferences as a map with defaults.
	 *
	 * @param string $login User login.
	 * @return array{default_access: string, single_event_pages: string}
	 */
	private function get_prefs_map( string $login ): array {
		$defaults = [
			'default_access'     => 'P',
			'single_event_pages' => 'on',
		];

		try {
			$user_repo = Container::get_instance()->get_user_repository();
			$prefs     = $user_repo->getPreferences( $login );
			foreach ( $prefs as $pref ) {
				if ( isset( $defaults[ $pref->key() ] ) ) {
					$defaults[ $pref->key() ] = $pref->value();
				}
			}
		} catch ( \Exception $e ) {
			// Use defaults on failure
		}

		return $defaults;
	}
}
