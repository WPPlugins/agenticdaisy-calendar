<?php

declare(strict_types=1);

namespace WebCalendar\WP;

defined( 'ABSPATH' ) || exit;

use WebCalendarDeps\Psr\Log\LoggerInterface;

/**
 * Processes event reminders and schedules them via WP-Cron.
 */
class ReminderProcessor {

	/**
	 * @var LoggerInterface
	 */
	private $logger;

	/**
	 * Constructor.
	 *
	 * @param LoggerInterface $logger Logger instance.
	 */
	public function __construct( LoggerInterface $logger ) {
		$this->logger = $logger;
	}

	/**
	 * Register the cron hook.
	 */
	public function register(): void {
		add_action( 'webcal_process_reminders', [ $this, 'process_reminders' ] );

		if ( ! wp_next_scheduled( 'webcal_process_reminders' ) ) {
			wp_schedule_event( time(), 'hourly', 'webcal_process_reminders' );
		}
	}

	/**
	 * Process pending reminders.
	 */
	public function process_reminders(): void {
		if ( ! \webcal_feature_available( 'email_notifications' ) ) {
			return;
		}

		try {
			$container = Container::get_instance();
			/** @var \WebCalendar\WP\Bridge\WpReminderRepository */
			$reminder_repo = $container->get( 'reminder_repository' );
			/** @var \WebCalendar\Core\Domain\Repository\UserRepositoryInterface */
			$user_repo = $container->get( 'user_repository' );
			/** @var \WebCalendar\Core\Application\Service\NotificationService */
			$notif_svc = $container->get( 'notification_service' );
			/** @var \WebCalendar\Core\Application\Service\EventService */
			$event_svc = $container->get( 'event_service' );

			$reminders = $reminder_repo->get_pending_reminders();

			foreach ( $reminders as $item ) {
				$reminder = $item['reminder'];
				$event_id = $reminder->eventId();

				$event = $event_svc->getEventById( new \WebCalendar\Core\Domain\ValueObject\EventId( $event_id ) );

				if ( ! $event ) {
					continue;
				}

				$user = $user_repo->findByLogin( $event->createdBy() );

				if ( $user ) {
					$notif_svc->sendReminder( $event, $user );
					$reminder_repo->mark_as_sent( $event_id );
				}
			}
		} catch ( \Exception $e ) {
			$this->logger->error( 'Failed to process reminders: ' . $e->getMessage() );
		}
	}
}
