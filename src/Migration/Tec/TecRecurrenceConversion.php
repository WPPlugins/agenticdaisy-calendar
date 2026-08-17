<?php
declare(strict_types=1);

namespace WebCalendar\WP\Migration\Tec;

defined( 'ABSPATH' ) || exit;

/**
 * Outcome of converting one ECP _EventRecurrence value.
 *
 * Either $rrule is a valid RFC 5545 RRULE (with any date exclusions in
 * $exdates), or it is null and the import must fall back to expanding the
 * event into standalone instances. $warnings explains every deviation —
 * nothing is dropped silently.
 *
 * @psalm-api Consumed by the mappers and import wizard in later stories.
 */
final class TecRecurrenceConversion {

	/**
	 * @param ?string      $rrule    RFC 5545 RRULE, or null on fallback.
	 * @param list<string> $exdates  Excluded starts, 'Y-m-d H:i:s' local.
	 * @param list<string> $warnings Human-readable conversion notes.
	 */
	public function __construct(
		public readonly ?string $rrule,
		public readonly array $exdates,
		public readonly array $warnings,
	) {
	}

	public function is_convertible(): bool {
		return null !== $this->rrule;
	}
}
