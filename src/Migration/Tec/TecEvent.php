<?php
declare(strict_types=1);

namespace WebCalendar\WP\Migration\Tec;

defined( 'ABSPATH' ) || exit;

/**
 * One event as read from The Events Calendar, unmapped.
 *
 * Field semantics follow the verified TEC 6.x postmeta contract
 * (tests/fixtures/tec/FORMAT-NOTES.md): local wall-clock dates in the
 * event's own timezone, ids referencing tribe_venue / tribe_organizer
 * posts, and the raw ECP recurrence array when present.
 *
 * @psalm-api Consumed by the mappers and import wizard in later stories.
 */
final class TecEvent {

	/**
	 * @param int                       $id           tribe_events post id.
	 * @param string                    $title        Post title.
	 * @param string                    $description  Post content (raw).
	 * @param int                       $author_id    WP user id of the post author.
	 * @param string                    $start_local  'Y-m-d H:i:s' in $timezone.
	 * @param string                    $end_local    'Y-m-d H:i:s' in $timezone.
	 * @param string                    $timezone     Olson timezone id.
	 * @param bool                      $all_day      All-day flag.
	 * @param ?int                      $venue_id     tribe_venue post id.
	 * @param ?int                      $organizer_id tribe_organizer post id.
	 * @param ?int                      $thumbnail_id Featured image attachment id.
	 * @param ?array<string, mixed>     $recurrence   Raw ECP _EventRecurrence array.
	 * @param list<int>                 $category_ids tribe_events_cat term ids.
	 * @param list<string>              $tag_names    post_tag term names. TEC
	 *        registers WordPress' shared tag taxonomy for tribe_events, so
	 *        events carry tags as well as categories. Names rather than ids
	 *        because WebCalendar tags are flat and matched by name.
	 * @param ?string                   $status       The Events Calendar's own
	 *        Event Status ('canceled' / 'postponed'), verbatim and untrimmed,
	 *        or null when the event carries none. A cancelled event stays
	 *        published in TEC, so this is the only signal that it is off.
	 */
	public function __construct(
		public readonly int $id,
		public readonly string $title,
		public readonly string $description,
		public readonly int $author_id,
		public readonly string $start_local,
		public readonly string $end_local,
		public readonly string $timezone,
		public readonly bool $all_day,
		public readonly ?int $venue_id,
		public readonly ?int $organizer_id,
		public readonly ?int $thumbnail_id,
		public readonly ?array $recurrence,
		public readonly array $category_ids,
		public readonly array $tag_names = array(),
		/**
		 * Events Calendar Pro Additional Field values, keyed by meta key.
		 *
		 * @var array<string, string>
		 */
		public readonly array $extras = array(),
		// Appended so existing callers keep working.
		public readonly ?string $status = null,
	) {
	}
}
