<?php
declare(strict_types=1);

namespace WebCalendar\WP\Security;

defined( 'ABSPATH' ) || exit;

/**
 * Keeps user search from becoming an email oracle.
 *
 * A wildcard search over user_email tells the caller whether a user's address
 * contains the probe, even when the response never includes the address, so a
 * Subscriber can recover it one character at a time. WordPress core closed the
 * same hole in its own users endpoint (CVE-2023-5561) by searching email only
 * for callers who may list users. The participant picker and the AI list-users
 * tool follow the same rule.
 */
final class UserSearch {

	/**
	 * Search columns for the current user.
	 *
	 * @return list<string>
	 */
	public static function columns(): array {
		return current_user_can( 'list_users' )
			? [ 'user_login', 'display_name', 'user_email' ]
			: [ 'user_login', 'display_name' ];
	}
}
