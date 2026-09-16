<?php
declare(strict_types=1);

namespace WebCalendar\WP\Security;

defined( 'ABSPATH' ) || exit;

use WebCalendar\Core\Domain\Entity\Event;
use WebCalendar\Core\Domain\ValueObject\AccessLevel;
use WebCalendar\Core\Domain\ValueObject\EventScope;

/**
 * The single place that decides whether the current viewer may see an event.
 *
 * This used to be a post-query pass inlined in EventsController::get_events().
 * Because it lived there, every other caller that fetched events straight from
 * the service — getEventsInDateRange(), search() — had no filtering at all,
 * and the omission was invisible: nothing failed, the result was simply too
 * large. Four such callers shipped (iCal export, CSV export, both AI/MCP read
 * abilities, site search), each returning Private and Confidential events in
 * full to viewers who had no claim on them.
 *
 * Routing every serialising path through here makes the filter the default
 * rather than something each new caller has to remember. Callers that
 * genuinely need the unfiltered set — an administrative export, a migration —
 * must say so explicitly by not calling this.
 *
 * The rules, in order:
 *   1. A viewer with `webcal_can_view_all_events` sees everything.
 *   2. A viewer sees their own events at every access level.
 *   3. A viewer sees events on a shared calendar they explicitly asked for.
 *   4. Everyone else sees Public events only.
 * On top of that, TENTATIVE events (pending frontend submissions) are visible
 * only to their submitter and to moderators, at any access level.
 */
final class EventVisibility {

	/**
	 * The scope to hand core for the current viewer.
	 *
	 * Anonymous visitors are pinned to Public in SQL so the database never
	 * returns a private row in the first place; filter() below is then a
	 * second line rather than the only one.
	 *
	 * Logged-in viewers get an administrative scope, which applies no access
	 * filter in SQL at all. That is deliberate and it is not a shortcut: what
	 * such a viewer may see depends on ownership, on the layer set and on
	 * webcal_can_view_all_events, and no single WHERE clause expresses those
	 * three at once. Narrowing here to "public OR own" would be wrong in both
	 * directions — it would hide the shared calendars rule 3 grants and blind
	 * a webcal_can_view_all_events admin to everything but their own.
	 *
	 * So the rule that makes this safe is a caller obligation: every caller
	 * that passes this scope to core MUST pass the result through filter()
	 * before serialising it. EventExposureTest is what holds them to it.
	 */
	public static function scope_for_viewer(): EventScope {
		return is_user_logged_in() ? EventScope::administrative() : EventScope::publicOnly();
	}

	/**
	 * Narrow a list of events to the ones this viewer may see.
	 *
	 * @param iterable<Event>       $events        Events straight from core.
	 * @param array<string, true>   $shared_logins Logins of shared calendars the
	 *                                             caller explicitly requested.
	 * @return list<Event>
	 */
	public static function filter( iterable $events, array $shared_logins = [] ): array {
		$visible = [];
		foreach ( $events as $event ) {
			if ( self::can_view( $event, $shared_logins ) ) {
				$visible[] = $event;
			}
		}
		return $visible;
	}

	/**
	 * Whether the current viewer may see one event.
	 *
	 * @param array<string, true> $shared_logins Logins of shared calendars the
	 *                                           caller explicitly requested.
	 */
	public static function can_view( Event $event, array $shared_logins = [] ): bool {
		if ( ! self::passes_moderation_check( $event ) ) {
			return false;
		}

		if ( current_user_can( 'webcal_can_view_all_events' ) ) {
			return true;
		}

		$login = self::current_login();

		if ( $login !== null && $event->createdBy() === $login ) {
			return true;
		}

		if ( isset( $shared_logins[ $event->createdBy() ] ) ) {
			return true;
		}

		return $event->access() === AccessLevel::PUBLIC;
	}

	/**
	 * Pending frontend submissions stay off the calendar until approved.
	 *
	 * Visible to whoever submitted them, and to anyone who can approve. This
	 * is what holds an unmoderated submission back, so it is checked before
	 * the access-level rules rather than alongside them.
	 */
	private static function passes_moderation_check( Event $event ): bool {
		if ( $event->status() !== 'TENTATIVE' ) {
			return true;
		}

		$login = self::current_login();
		if ( $login !== null && $event->createdBy() === $login ) {
			return true;
		}

		return current_user_can( 'webcal_can_approve' );
	}

	/**
	 * The current viewer's login, or null when there is no usable one.
	 *
	 * An anonymous request carries an empty WP_User whose `user_login` reads
	 * back as `false` (WP_User::__get() falls through to get_user_meta( 0 )),
	 * so this deliberately returns null rather than a falsy string: comparing
	 * `'' === $event->createdBy()` would hand ownership of every
	 * blank-creator event to every logged-out visitor.
	 *
	 * @psalm-suppress RedundantCastGivenDocblockType -- The cast is not
	 * redundant at runtime. wordpress-stubs types WP_User::$user_login as
	 * string, but an empty user returns false from the magic getter; both
	 * Psalm and PHPStan believe the stub. Dropping the cast to satisfy Psalm
	 * makes PHPStan demand the is_string() check back, and dropping both
	 * reintroduces the false-vs-'' bug this guards.
	 */
	private static function current_login(): ?string {
		if ( ! is_user_logged_in() ) {
			return null;
		}

		// The cast is load-bearing: WP_User types user_login as string, but an
		// empty user reports it as false at runtime, and `false === (string)`
		// comparisons behave differently from `'' === (string)`.
		$login = (string) wp_get_current_user()->user_login;

		return $login === '' ? null : $login;
	}
}
