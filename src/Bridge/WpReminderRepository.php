<?php

declare(strict_types=1);

namespace WebCalendar\WP\Bridge;

defined( 'ABSPATH' ) || exit;

use WebCalendar\Core\Domain\Repository\ReminderRepositoryInterface;

/**
 * WordPress bridge for the core Reminder repository.
 */
class WpReminderRepository {

	private ReminderRepositoryInterface $reminder_repo;

	public function __construct( ReminderRepositoryInterface $reminder_repo ) {
		$this->reminder_repo = $reminder_repo;
	}

	/**
	 * Get pending reminders that need to be sent.
	 *
	 * @return array<int, array{reminder: \WebCalendar\Core\Domain\Entity\Reminder, event_name: string, event_description: string, event_location: string, event_date: int, event_time: int}>
	 */
	public function get_pending_reminders(): array {
		return $this->reminder_repo->findPending();
	}

	/**
	 * Mark a reminder as sent.
	 *
	 * @param int $id Event ID.
	 */
	public function mark_as_sent( int $id ): void {
		$this->reminder_repo->markSent( $id );
	}
}
