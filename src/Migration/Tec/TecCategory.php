<?php
declare(strict_types=1);

namespace WebCalendar\WP\Migration\Tec;

defined( 'ABSPATH' ) || exit;

/**
 * A tribe_events_cat term. parent_id is 0 for top-level terms; the mapper
 * flattens the hierarchy since WebCalendar categories are flat.
 *
 * @psalm-api Consumed by the mappers and import wizard in later stories.
 */
final class TecCategory {

	public function __construct(
		public readonly int $term_id,
		public readonly string $name,
		public readonly string $slug,
		public readonly int $parent_id,
	) {
	}
}
