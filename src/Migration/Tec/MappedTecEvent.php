<?php
declare(strict_types=1);

namespace WebCalendar\WP\Migration\Tec;

use WebCalendar\Core\Domain\Entity\Event;

defined( 'ABSPATH' ) || exit;

/**
 * One TEC event mapped into WebCalendar terms, ready for the import engine.
 *
 * The core Event entity carries everything the webcal_entry row needs;
 * the sidecar fields are the pieces that live outside the entity: category
 * names to match-or-create, the Media Library attachment to reference
 * (ADR-3), venue coordinates (no live pipeline today — cal_geo_lat/lng
 * exist in the schema but nothing reads them; the engine decides), the
 * instance-expansion flag for non-convertible recurrences, and warnings.
 *
 * @psalm-api Consumed by the import engine and wizard in later stories.
 */
final class MappedTecEvent {

	/**
	 * @param Event        $event                    Mapped core entity.
	 * @param list<string> $category_names           Flattened category names.
	 * @param ?int         $thumbnail_id             Attachment id, if any.
	 * @param ?float       $lat                      Venue latitude, if any.
	 * @param ?float       $lng                      Venue longitude, if any.
	 * @param bool         $needs_instance_expansion Import occurrences as
	 *                                               standalone events.
	 * @param list<string> $warnings                 Mapping notes.
	 * @param list<string> $tag_names                post_tag names to match-
	 *                                               or-create as tags.
	 */
	public function __construct(
		public readonly Event $event,
		public readonly array $category_names,
		public readonly ?int $thumbnail_id,
		public readonly ?float $lat,
		public readonly ?float $lng,
		public readonly bool $needs_instance_expansion,
		public readonly array $warnings,
		// Core 4.6 entities (unsaved, id 0): the engine matchOrCreates
		// them and links the event (appended so callers keep working).
		public readonly ?\WebCalendar\Core\Domain\Entity\Venue $venue = null,
		public readonly ?\WebCalendar\Core\Domain\Entity\Organizer $organizer = null,
		/**
		 * Custom field values, already keyed by this site's field names
		 * rather than The Events Calendar's meta keys.
		 *
		 * @var array<string, string>
		 */
		public readonly array $extras = array(),
		// TEC's post_tag terms, to match-or-create as WebCalendar tags.
		// Kept apart from $category_names all the way through: the two share
		// a table and an assignment path, and merging them early is how a
		// tag ends up colouring a calendar.
		public readonly array $tag_names = array(),
	) {
	}
}
