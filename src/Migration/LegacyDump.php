<?php
/**
 * Parsed contents of a WebCalendar 1.9.x SQL export.
 *
 * @package WebCalendar\WP\Migration
 */

declare(strict_types=1);

namespace WebCalendar\WP\Migration;

defined( 'ABSPATH' ) || exit;

/**
 * Immutable result of parsing a legacy SQL dump.
 *
 * Row values are strings or null exactly as they appeared in the dump;
 * interpretation (ints, timezone rebasing) happens in LegacyTransformer.
 *
 * Consumed by the migration wizard (next step of Phase 2); currently
 * exercised via tests only, hence the dead-code suppressions.
 *
 * @psalm-suppress PossiblyUnusedProperty
 * @psalm-suppress PossiblyUnusedMethod
 */
final class LegacyDump {

	/**
	 * @param array<string, string>                                $metadata       Key/value pairs from the `-- webcalendar-export:` header.
	 * @param string                                               $charset        Connection charset declared in the dump ('' if none found).
	 * @param array<string, list<array<string, string|null>>>     $tables         Parsed rows keyed by table name.
	 * @param list<string>                                         $warnings       Non-fatal problems encountered while parsing.
	 * @param array<string, int>                                   $skipped_tables INSERT statements ignored, keyed by table name.
	 */
	public function __construct(
		public readonly array $metadata,
		public readonly string $charset,
		public readonly array $tables,
		public readonly array $warnings,
		public readonly array $skipped_tables
	) {
	}

	/**
	 * Rows parsed for a table (empty list if the table was absent).
	 *
	 * @psalm-suppress PossiblyUnusedMethod
	 * @return list<array<string, string|null>>
	 */
	public function rows( string $table ): array {
		return $this->tables[ $table ] ?? array();
	}

	/**
	 * @psalm-suppress PossiblyUnusedMethod
	 */
	public function count( string $table ): int {
		return count( $this->tables[ $table ] ?? array() );
	}
}
