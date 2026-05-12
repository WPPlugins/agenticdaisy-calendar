<?php

declare(strict_types=1);

namespace WebCalendar\WP\Bridge;

defined( 'ABSPATH' ) || exit;

use WebCalendar\Core\Domain\Repository\EventRepositoryInterface;
use WebCalendar\Core\Domain\ValueObject\EventId;

/**
 * Repository for event participants.
 *
 * Delegates to core's EventRepositoryInterface for SQL operations.
 * WordPress-specific validation (user existence) happens here.
 */
class WpParticipantRepository {

	private EventRepositoryInterface $event_repo;

	public function __construct( EventRepositoryInterface $event_repo ) {
		$this->event_repo = $event_repo;
	}

	/**
	 * Get participants for an event.
	 *
	 * @param int $event_id Event ID.
	 * @return array<string> List of participant logins.
	 */
	public function get_participants( int $event_id ): array {
		return $this->event_repo->getParticipants( new EventId( $event_id ) );
	}

	/**
	 * Get participants for multiple events in a single query.
	 *
	 * @param array<int> $event_ids Event IDs.
	 * @return array<int, array<string>> Map of event_id => participant logins.
	 */
	public function get_participants_batch( array $event_ids ): array {
		if ( empty( $event_ids ) ) {
			return [];
		}
		return $this->event_repo->getParticipantsBatch(
			array_map( fn( int $id ) => new EventId( $id ), $event_ids )
		);
	}

	/**
	 * Save participants for an event.
	 *
	 * Validates each login against WordPress before delegating to core.
	 *
	 * @param int          $event_id     Event ID.
	 * @param array<string> $participants List of participant logins.
	 *
	 * @psalm-suppress PossiblyUnusedMethod -- called from EventsController create/update flows
	 */
	public function save_participants( int $event_id, array $participants ): void {
		$validated = [];
		foreach ( $participants as $login ) {
			$login = trim( sanitize_text_field( $login ) );
			if ( '' === $login || strlen( $login ) > 60 ) {
				continue;
			}
			// Verify user exists in WordPress
			$user = get_user_by( 'login', $login );
			if ( ! $user ) {
				continue;
			}
			$validated[] = $login;
		}
		$this->event_repo->saveParticipants( new EventId( $event_id ), $validated );
	}
}
