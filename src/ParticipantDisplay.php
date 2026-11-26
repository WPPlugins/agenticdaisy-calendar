<?php
declare(strict_types=1);

namespace WebCalendar\WP;

defined( 'ABSPATH' ) || exit;

/**
 * Whether participants are shown: in the calendar popups and on the
 * event's page (Settings > Participants). On until a site turns it off.
 *
 * Shown or not, readers only ever get names (WpParticipantRepository::
 * display_names()); the logins go only to people who may edit the event.
 */
final class ParticipantDisplay {

	public const OPTION = 'webcal_show_participants';

	/** Whether this site shows participants. */
	public static function enabled(): bool {
		$value = get_option( self::OPTION, 'yes' );
		return ! is_scalar( $value ) || 'no' !== (string) $value;
	}
}
