<?php
declare(strict_types=1);

namespace WebCalendar\WP\Migration\Tec;

defined( 'ABSPATH' ) || exit;

/**
 * A venue as read from The Events Calendar (tribe_venue post + meta).
 *
 * Every field except the name may be absent on real sites; absent meta is
 * null, never an empty string. Coordinates are plain postmeta written by
 * ECP geocoding but present on free-TEC sites too.
 *
 * @psalm-api Consumed by the mappers and import wizard in later stories.
 */
final class TecVenue {

	public function __construct(
		public readonly int $id,
		public readonly string $name,
		public readonly ?string $address,
		public readonly ?string $city,
		public readonly ?string $state,
		public readonly ?string $zip,
		public readonly ?string $country,
		public readonly ?string $phone,
		public readonly ?string $website,
		public readonly ?float $lat,
		public readonly ?float $lng,
	) {
	}
}
