<?php
declare(strict_types=1);

namespace WebCalendar\WP\Security;

defined( 'ABSPATH' ) || exit;

use WebCalendar\Core\Domain\Entity\Event;

/**
 * Whether the current user may edit an event.
 *
 * Anyone holding webcal_can_edit_others may edit any event; otherwise only
 * its creator, and only while holding webcal_can_edit. The REST update check
 * enforces this, and the frontend shows its "Edit" link by the same answer
 * (the event's `can_edit` field), so the two cannot disagree.
 */
final class EventEditPermission {

	/**
	 * @param Event $event The event.
	 */
	public static function allows( Event $event ): bool {
		if ( ! is_user_logged_in() ) {
			return false;
		}
		if ( current_user_can( 'webcal_can_edit_others' ) ) {
			return true;
		}
		return self::owns( $event ) && current_user_can( 'webcal_can_edit' );
	}

	/**
	 * Whether the current user created the event.
	 *
	 * @param Event $event The event.
	 */
	public static function owns( Event $event ): bool {
		// A visitor's empty WP_User reads back false, not '': the strict
		// comparison never matches it to an event.
		$login = wp_get_current_user()->user_login;
		return '' !== $login && $event->createdBy() === $login;
	}
}
