<?php

declare(strict_types=1);

namespace WebCalendar\WP;

defined( 'ABSPATH' ) || exit;

use WebCalendar\Core\Domain\Entity\Event;
use WebCalendar\Core\Domain\ValueObject\EventId;
use WebCalendar\Core\Domain\ValueObject\AccessLevel;

/**
 * Orchestrates high-level event actions including notifications and metadata.
 *
 * Bridges core EventService with WordPress-specific concerns
 * (participants, categories, attachments).
 */
class EventActionService {

	/**
	 * Save a category association for an event.
	 *
	 * Category assignments are stored per owner (webcal_entry_categories.cat_owner)
	 * and the REST feed reads them by the event's creator. For events owned by a
	 * synthetic creator (e.g. global holidays under '__holidays__'), pass that
	 * creator as $owner so the assignment is readable; otherwise it defaults to
	 * the current user.
	 *
	 * @param int         $event_id Event ID.
	 * @param int         $cat_id   Category ID.
	 * @param string|null $owner    Assignment owner; defaults to the current user.
	 */
	public function save_category( int $event_id, int $cat_id, ?string $owner = null ): void {
		$container = Container::get_instance();
		/** @var \WebCalendar\Core\Domain\Repository\CategoryRepositoryInterface */
		$category_repo = $container->get( 'category_repository' );
		$user_login    = $owner ?? \wp_get_current_user()->user_login;
		$category_repo->assignToEvent(
			new EventId( $event_id ),
			$user_login,
			[ $cat_id ]
		);
	}

	/**
	 * Delete category associations for an event.
	 *
	 * @param int $event_id Event ID.
	 */
	public function delete_category( int $event_id ): void {
		$container = Container::get_instance();
		/** @var \WebCalendar\Core\Domain\Repository\CategoryRepositoryInterface */
		$category_repo = $container->get( 'category_repository' );
		$user_login    = \wp_get_current_user()->user_login;
		$category_repo->assignToEvent(
			new EventId( $event_id ),
			$user_login,
			[]
		);
	}

	/**
	 * Notify participants about an event change.
	 *
	 * @param Event          $event              Event entity.
	 * @param array<string>  $participant_logins User logins.
	 */
	public function notify_participants( Event $event, array $participant_logins ): void {
		// email_notifications is a free-tier feature; no gating.
		$container = Container::get_instance();
		/** @var \WebCalendar\Core\Domain\Repository\UserRepositoryInterface */
		$user_repo = $container->get( 'user_repository' );
		/** @var \WebCalendar\WP\NotificationManager */
		$notification_mgr = $container->get( 'notification_manager' );

		$participants = [];
		foreach ( $participant_logins as $login ) {
			$user = $user_repo->findByLogin( $login );
			if ( $user ) {
				$participants[] = $user;
			}
		}

		if ( ! empty( $participants ) ) {
			$notification_mgr->notify_participants( $event, $participants );
		}
	}

	/**
	 * Parse an access level string to an AccessLevel enum.
	 *
	 * @param string $value Access level value (P, C, or R).
	 * @return AccessLevel
	 */
	public function parse_access_level( string $value ): AccessLevel {
		return match ( \sanitize_text_field( $value ) ) {
			'R'     => AccessLevel::PRIVATE,
			'C'     => AccessLevel::CONFIDENTIAL,
			default => AccessLevel::PUBLIC,
		};
	}
}
