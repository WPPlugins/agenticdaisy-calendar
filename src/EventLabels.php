<?php
declare(strict_types=1);

namespace WebCalendar\WP;

defined( 'ABSPATH' ) || exit;

use WebCalendar\Core\Domain\Entity\Category;

/**
 * Splitting an event's labels into categories and tags.
 *
 * Core stores both kinds in one table and `getForEvent()` returns them
 * together, which is what most callers want. Export is the exception: the
 * iCal writer needs them apart so `X-WEBCAL-TAGS` can record which of the
 * names in `CATEGORIES` were tags. Every export path needs the same split,
 * so it lives here rather than four times over.
 */
final class EventLabels {

	/**
	 * @param array<array-key, Category> $labels Whatever getForEvent()
	 *        returned — its keys are not meaningful here, only the order.
	 * @return array{categories: list<string>, tags: list<string>} Names, in
	 *         the order given — categories first in the exported CATEGORIES
	 *         list, so a reader taking the first entry gets a category.
	 */
	public static function partition( array $labels ): array {
		$split = array(
			'categories' => array(),
			'tags'       => array(),
		);

		foreach ( $labels as $label ) {
			$split[ $label->isTag() ? 'tags' : 'categories' ][] = $label->name();
		}

		return $split;
	}
}
