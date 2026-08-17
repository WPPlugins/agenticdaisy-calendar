<?php
declare(strict_types=1);

namespace WebCalendar\WP\Migration\Tec;

defined( 'ABSPATH' ) || exit;

/**
 * An organizer as read from The Events Calendar (tribe_organizer post + meta).
 *
 * Contact fields are independent and each may be absent; absent meta is
 * null, never an empty string.
 *
 * @psalm-api Consumed by the mappers and import wizard in later stories.
 */
final class TecOrganizer {

	public function __construct(
		public readonly int $id,
		public readonly string $name,
		public readonly ?string $phone,
		public readonly ?string $email,
		public readonly ?string $website,
	) {
	}
}
