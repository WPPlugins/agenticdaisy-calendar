<?php

declare(strict_types=1);

namespace WebCalendar\WP\REST;

defined( 'ABSPATH' ) || exit;

use WebCalendar\Core\Domain\Entity\Event;
use WebCalendar\WP\Container;
use WebCalendar\WP\SingleEventPage;

/**
 * Transforms Event entities and occurrences into REST API response arrays.
 */
class EventTransformer {

	/**
	 * Prepare an event entity for the REST response.
	 *
	 * @param Event $event Event entity.
	 * @param array<string, mixed>|null $preloaded Pre-loaded data (participants, category, attachments).
	 * @return array<string, mixed>
	 */
	public function transform_event( Event $event, ?array $preloaded = null ): array {
		if ( $preloaded ) {
			$participants      = $preloaded['participants'] ?? [];
			$attachments       = $preloaded['attachments'] ?? [];
			$category          = $preloaded['category'] ?? [
				'id'    => null,
				'color' => null,
			];
			$featured_image_id = $preloaded['featured_image_id'] ?? 0;
		} else {
			$container         = Container::get_instance();
			$participant_repo  = $container->get_participant_repository();
			$participants      = $participant_repo->get_participants( $event->id()->value() );
			$attachments       = get_option( 'webcal_attachments_' . $event->id()->value(), [] );
			$category          = $this->get_category_for_event( $event );
			$fi_raw            = get_option( 'webcal_featured_image_' . $event->id()->value(), 0 );
			$featured_image_id = is_numeric( $fi_raw ) ? (int) $fi_raw : 0;
		}

		// Resolve featured image ID to URL
		/** @var int $featured_image_id */
		$featured_image_url = '';
		if ( $featured_image_id > 0 ) {
			$url = \wp_get_attachment_url( $featured_image_id );
			if ( $url ) {
				$featured_image_url = $url;
			}
		}

		// Resolve attachment IDs to fresh URLs and ensure filenames are present
		$resolved_attachments = [];
		if ( ! empty( $attachments ) && is_array( $attachments ) ) {
			foreach ( $attachments as $attachment ) {
				if ( is_array( $attachment ) && ! empty( $attachment['id'] ) ) {
					$aid = is_scalar( $attachment['id'] ) ? (int) $attachment['id'] : 0;
					$url = \wp_get_attachment_url( $aid );
					if ( $url ) {
						$attachment['url'] = $url;
						if ( empty( $attachment['filename'] ) ) {
							$attachment['filename'] = \basename( $url );
						}
					}
				}
				/** @var array{id?: int|string, url?: string, filename?: string} $attachment */
				$resolved_attachments[] = $attachment;
			}
		}

		// All-day events use date-only format
		$date_format = $event->isAllDay() ? 'Y-m-d' : 'Y-m-d\TH:i:s';

		/** @var array{id: int|null, color: string|null} $safe_category */
		$safe_category = is_array( $category ) ? $category : [
			'id'    => null,
			'color' => null,
		];

		$desc = do_shortcode( $event->description() );

		return [
			'id'                 => $event->id()->value(),
			'title'              => $event->name(),
			'start'              => $event->start()->format( $date_format ),
			'end'                => $event->isAllDay() ? $event->start()->format( $date_format ) : $event->end()->format( $date_format ),
			'description'        => \wp_kses_post( $desc ),
			'description_format' => $desc !== wp_strip_all_tags( $desc ) ? 'html' : 'text',
			'location'           => $event->location(),
			'url'                => SingleEventPage::get_event_url( $event ),
			'duration'           => $event->duration(),
			'allDay'             => $event->isAllDay(),
			'access'             => $event->access()->value,
			'rrule'              => $event->recurrence()->rule()?->toString() ?? '',
			'createdBy'          => $event->createdBy(),
			'isHoliday'          => $event->createdBy() === '__holidays__',
			'participants'       => $participants,
			'attachments'        => $resolved_attachments,
			'category_id'        => $safe_category['id'],
			'category_color'     => $safe_category['color'],
			'status'             => $event->status(),
			'featured_image_id'  => $featured_image_id > 0 ? $featured_image_id : null,
			'featured_image_url' => $featured_image_url !== '' ? $featured_image_url : null,
		];
	}

	/**
	 * Prepare an occurrence for the REST response.
	 *
	 * @param \WebCalendarDeps\Icalendar\Recurrence\Occurrence $occurrence Recurrence occurrence.
	 * @param Event                            $event      Event entity.
	 * @param array<string, mixed>|null        $preloaded  Pre-loaded data.
	 * @return array<string, mixed>
	 *
	 * @psalm-suppress PossiblyUnusedMethod -- called from EventsController::expand_recurrence_via_core() to render each occurrence
	 */
	public function transform_occurrence( \WebCalendarDeps\Icalendar\Recurrence\Occurrence $occurrence, Event $event, ?array $preloaded = null ): array {
		$data = $this->transform_event( $event, $preloaded );

		$occ_start = $occurrence->getStart();
		$end       = $occurrence->getEnd();
		if ( ! $end ) {
			$end = $occ_start->modify( '+' . $event->duration() . ' minutes' );
		}

		$date_format = $event->isAllDay() ? 'Y-m-d' : 'Y-m-d\TH:i:s';

		$data['start']        = $occ_start->format( $date_format );
		$data['end']          = $event->isAllDay() ? $occ_start->format( $date_format ) : $end->format( $date_format );
		$data['isOccurrence'] = true;

		// Update URL to include occurrence date so the single event page shows
		// this instance's date instead of the base event's original date.
		$data['url'] = SingleEventPage::get_event_url( $event, $occ_start );

		return $data;
	}

	/**
	 * Get the primary category info for an event.
	 *
	 * @param Event $event Event entity.
	 * @return array{id: int|null, color: string|null}
	 */
	public function get_category_for_event( Event $event ): array {
		try {
			$category_repo = Container::get_instance()->get_category_repository();
			// Category assignments belong to the event's creator (they are stored
			// per assigning user), so read them as the creator, not the viewer —
			// otherwise the event shows uncategorised to other users.
			$categories = $category_repo->getForEvent( $event->id(), $event->createdBy() );
			if ( ! empty( $categories ) ) {
				return [
					'id'    => $categories[0]->id(),
					'color' => $categories[0]->color(),
				];
			}
			// phpcs:ignore Generic.CodeAnalysis.EmptyStatement.DetectedCatch -- category lookup is non-critical
		} catch ( \Exception $e ) {
			// Category unavailable; show event without color.
		}
		return [
			'id'    => null,
			'color' => null,
		];
	}

	/**
	 * Batch-load attachment data for multiple events.
	 *
	 * Replaces per-event get_option() calls with a single SQL IN query so that
	 * large date-range requests do not bloat the WP object cache.
	 *
	 * @param array<int> $event_ids Event IDs.
	 * @return array<int, mixed> Map of event_id => attachment value. Event IDs
	 *                           with no stored attachments are absent; callers use ?? [].
	 */
	public function get_attachments_batch( array $event_ids ): array {
		if ( empty( $event_ids ) ) {
			return [];
		}

		global $wpdb;
		$option_names = array_map( fn( $id ) => 'webcal_attachments_' . $id, $event_ids );
		$placeholders = implode( ',', array_fill( 0, count( $option_names ), '%s' ) );

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$results = $wpdb->get_results(
			// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- $placeholders is a dynamically-built list of %s tokens
			$wpdb->prepare(
				"SELECT option_name, option_value
				   FROM {$wpdb->prefix}options
				  WHERE option_name IN ($placeholders)",
				...$option_names
			),
			// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
			ARRAY_A
		);

		$map = [];
		if ( $results ) {
			foreach ( $results as $row ) {
				$id         = (int) substr( $row['option_name'], strlen( 'webcal_attachments_' ) );
				$map[ $id ] = maybe_unserialize( $row['option_value'] );
			}
		}
		return $map;
	}

	/**
	 * Batch-load featured image IDs for multiple events.
	 *
	 * Single SQL query for all webcal_featured_image_* options matching the
	 * given event IDs.
	 *
	 * @param array<int> $event_ids Event IDs.
	 * @return array<int, int> Map of event_id => attachment_id.
	 */
	public function get_featured_images_batch( array $event_ids ): array {
		if ( empty( $event_ids ) ) {
			return [];
		}

		global $wpdb;
		$option_names = array_map( fn( $id ) => 'webcal_featured_image_' . $id, $event_ids );
		$placeholders = implode( ',', array_fill( 0, count( $option_names ), '%s' ) );

		// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching
		$results = $wpdb->get_results(
			// phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- $placeholders is a dynamically-built list of %s tokens
			$wpdb->prepare(
				"SELECT option_name, option_value
				   FROM {$wpdb->prefix}options
				  WHERE option_name IN ($placeholders)",
				...$option_names
			),
			// phpcs:enable WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
			ARRAY_A
		);

		$map = [];
		if ( $results ) {
			foreach ( $results as $row ) {
				$id         = (int) substr( $row['option_name'], strlen( 'webcal_featured_image_' ) );
				$map[ $id ] = (int) $row['option_value'];
			}
		}
		return $map;
	}

	/**
	 * Batch-load categories for multiple events.
	 *
	 * @param array<int> $event_ids  Event IDs.
	 * @param string     $user_login User login for category ownership.
	 * @return array<int, array{id: int, color: string|null}>
	 */
	public function get_categories_batch( array $event_ids, string $user_login ): array {
		if ( empty( $event_ids ) ) {
			return [];
		}

		$category_repo = Container::get_instance()->get_category_repository();
		return $category_repo->getForEventsBatch(
			array_map( fn( int $id ) => new \WebCalendar\Core\Domain\ValueObject\EventId( $id ), $event_ids ),
			$user_login
		);
	}
}
