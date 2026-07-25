<?php
declare(strict_types=1);

namespace WebCalendar\WP\CLI;

defined( 'ABSPATH' ) || exit;

use WebCalendar\WP\Container;
use WebCalendar\WP\Admin\LegacyMigrationTab;
use WebCalendar\WP\Migration\LegacyDumpParser;
use WebCalendar\WP\Migration\LegacyMigrationImporter;
use WebCalendar\Core\Domain\ValueObject\DateRange;
use DateTimeImmutable;

/**
 * WP-CLI commands for WebCalendar.
 */
final class WebCalCommand {

	/**
	 * Display calendar statistics.
	 *
	 * ## EXAMPLES
	 *
	 *     wp webcal stats
	 *
	 * @subcommand stats
	 */
	/**
	 * @psalm-suppress PossiblyUnusedMethod -- Registered via WP_CLI::add_command().
	 * @psalm-suppress UnusedParam -- WP-CLI mandates the $args/$assoc_args signature.
	 *
	 * @param array<int, string> $args Positional arguments.
	 * @param array<string, string> $assoc_args Associative arguments.
	 */
	public function stats( array $args, array $assoc_args ): void {
		global $wpdb;

		// phpcs:disable WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- CLI-only stats queries
		$total_events = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i', $wpdb->prefix . 'webcal_entry' ) );
		$categories   = (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM %i WHERE cat_status = 'A'", $wpdb->prefix . 'webcal_categories' ) );
		$users        = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(DISTINCT cal_create_by) FROM %i', $wpdb->prefix . 'webcal_entry' ) );
		$remotes      = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i WHERE cal_url IS NOT NULL', $wpdb->prefix . 'webcal_nonuser_cals' ) );
		$repeating    = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i', $wpdb->prefix . 'webcal_entry_repeats' ) );
		$log_entries  = (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i', $wpdb->prefix . 'webcal_entry_log' ) );
		// phpcs:enable

		\WP_CLI::log( '' );
		\WP_CLI::log( '  WebCalendar Statistics' );
		\WP_CLI::log( '  ─────────────────────' );
		\WP_CLI::log( sprintf( '  Total Events:      %s', number_format( $total_events ) ) );
		\WP_CLI::log( sprintf( '  Repeating Events:  %s', number_format( $repeating ) ) );
		\WP_CLI::log( sprintf( '  Categories:        %s', number_format( $categories ) ) );
		\WP_CLI::log( sprintf( '  Active Users:      %s', number_format( $users ) ) );
		\WP_CLI::log( sprintf( '  Remote Calendars:  %s', number_format( $remotes ) ) );
		\WP_CLI::log( sprintf( '  Audit Log Entries: %s', number_format( $log_entries ) ) );

		$raw_sync = get_option( 'webcal_last_sync_time', '' );
		if ( ! empty( $raw_sync ) && is_scalar( $raw_sync ) ) {
			$sync_time = (int) $raw_sync;
			// translators: %s is a relative time like "2 hours ago"
			\WP_CLI::log( sprintf( '  Last Sync:         %s', human_time_diff( $sync_time ) . ' ' . __( 'ago', 'agenticdaisy-calendar' ) ) );
		} else {
			\WP_CLI::log( '  Last Sync:         ' . __( 'Never', 'agenticdaisy-calendar' ) );
		}
		\WP_CLI::log( '' );
	}

	/**
	 * Export events to an ICS file.
	 *
	 * ## OPTIONS
	 *
	 * [<file>]
	 * : Output file path. Defaults to stdout.
	 *
	 * [--start=<date>]
	 * : Start date (YYYY-MM-DD). Defaults to 1 year ago.
	 *
	 * [--end=<date>]
	 * : End date (YYYY-MM-DD). Defaults to 1 year from now.
	 *
	 * ## EXAMPLES
	 *
	 *     wp webcal export calendar.ics
	 *     wp webcal export --start=2026-01-01 --end=2026-12-31 > year.ics
	 *
	 * @subcommand export
	 */
	/**
	 * @psalm-suppress PossiblyUnusedMethod -- Registered via WP_CLI::add_command().
	 *
	 * @param array<int, string> $args Positional arguments.
	 * @param array<string, string> $assoc_args Associative arguments.
	 */
	public function export( array $args, array $assoc_args ): void {
		$container     = Container::get_instance();
		$event_service = $container->get_event_service();
		$export_svc    = $container->get_export_service();
		$category_repo = $container->get_category_repository();

		$now   = new DateTimeImmutable();
		$start = isset( $assoc_args['start'] ) ? new DateTimeImmutable( $assoc_args['start'] ) : $now->modify( '-1 year' );
		$end   = isset( $assoc_args['end'] ) ? new DateTimeImmutable( $assoc_args['end'] ) : $now->modify( '+1 year' );
		$range = new DateRange( $start, $end );

		$events = $event_service->getEventsInDateRange( $range );

		$category_map = [];
		foreach ( $events as $event ) {
			$eid  = $event->id()->value();
			$cats = $category_repo->getForEvent( $event->id(), $event->createdBy() );
			if ( ! empty( $cats ) ) {
				$category_map[ $eid ] = array_map( fn( $c ) => $c->name(), $cats );
			}
		}

		$ics   = $export_svc->exportIcal( $events, $category_map );
		$count = iterator_count( $events );

		if ( isset( $args[0] ) && $args[0] !== '' ) {
			// WPORG-11.5: route file I/O through WP_Filesystem. In CLI
			// context this resolves to the "direct" backend (native file
			// functions), but going through the WP abstraction is what
			// the coding standards expect.
			$written = $this->filesystem()->put_contents( $args[0], $ics );
			if ( false === $written ) {
				\WP_CLI::error( sprintf( 'Could not write file: %s', $args[0] ) );
				return;
			}
			// translators: 1: number of events, 2: file path
			\WP_CLI::success( sprintf( __( 'Exported %1$d events to %2$s', 'agenticdaisy-calendar' ), $count, $args[0] ) );
		} else {
			// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- ICS output to CLI stdout, not HTML
			echo $ics;
		}
	}

	/**
	 * Import events from an ICS file.
	 *
	 * ## OPTIONS
	 *
	 * <file>
	 * : Path to the .ics file to import.
	 *
	 * [--user=<login>]
	 * : WordPress user login to own imported events. Defaults to current user.
	 *
	 * ## EXAMPLES
	 *
	 *     wp webcal import calendar.ics
	 *     wp webcal import holidays.ics --user=admin
	 *
	 * @subcommand import
	 */
	/**
	 * @psalm-suppress PossiblyUnusedMethod -- Registered via WP_CLI::add_command().
	 *
	 * @param array<int, string> $args Positional arguments.
	 * @param array<string, string> $assoc_args Associative arguments.
	 */
	public function import( array $args, array $assoc_args ): void {
		$file = $args[0];
		// WPORG-11.5: route file I/O through WP_Filesystem; see export().
		$fs = $this->filesystem();
		if ( ! $fs->exists( $file ) ) {
			\WP_CLI::error( sprintf( 'File not found: %s', $file ) );
			return;
		}

		$content = $fs->get_contents( $file );
		if ( false === $content ) {
			\WP_CLI::error( sprintf( 'Could not read file: %s', $file ) );
			return;
		}

		$login = $assoc_args['user'] ?? wp_get_current_user()->user_login;
		if ( empty( $login ) ) {
			\WP_CLI::error( 'No user specified. Use --user=<login> or run as a logged-in user.' );
			return;
		}

		$container      = Container::get_instance();
		$import_service = $container->get_import_service();

		try {
			$user_repo = $container->get_user_repository();
			$user      = $user_repo->findByLogin( $login );
			if ( $user === null ) {
				\WP_CLI::error( sprintf( 'User not found: %s', $login ) );
				return;
			}
			$result = $import_service->importIcal( $content, $user );
			\WP_CLI::success(
				sprintf(
				// translators: 1: imported count, 2: skipped count
					__( 'Imported %1$d events, skipped %2$d duplicates.', 'agenticdaisy-calendar' ),
					$result->importedCount,
					$result->skippedCount
				)
			);
		} catch ( \Exception $e ) {
			\WP_CLI::error( $e->getMessage() );
		}
	}

	/**
	 * Migrate a WebCalendar 1.9 database export into this site.
	 *
	 * Reads a SQL dump of the legacy webcal_* tables straight from disk, so it
	 * is NOT limited by upload_max_filesize / post_max_size — the way to import
	 * a large legacy calendar that the admin wizard cannot accept.
	 *
	 * ## OPTIONS
	 *
	 * <file>
	 * : Path to the .sql export (WebCalendar 1.9 "Export for WordPress", or a
	 *   plain mysqldump of the webcal_* tables).
	 *
	 * [--map=<json>]
	 * : JSON object mapping legacy logins to WordPress logins, e.g.
	 *   '{"jsmith":"john"}'. Unlisted legacy users auto-map to a WordPress
	 *   account with the same login when one exists.
	 *
	 * [--create-missing]
	 * : Create WordPress accounts for legacy users with no matching login
	 *   (each gets a password-setup email). Otherwise their events are skipped.
	 *
	 * [--include=<list>]
	 * : Comma-separated extras to import. Accepts: categories, reminders,
	 *   layers, remote_cals, site_extras. Default: all.
	 *
	 * [--dry-run]
	 * : Parse and report what would be imported, without writing anything.
	 *
	 * ## EXAMPLES
	 *
	 *     wp webcal migrate webcal-export.sql
	 *     wp webcal migrate dump.sql --create-missing
	 *     wp webcal migrate dump.sql --map='{"jsmith":"john"}' --include=categories,reminders
	 *     wp webcal migrate dump.sql --dry-run
	 *
	 * @subcommand migrate
	 *
	 * @psalm-suppress PossiblyUnusedMethod -- Registered via WP_CLI::add_command().
	 *
	 * @psalm-suppress RedundantCastGivenDocblockType -- defensive coercion PHPStan Level 9 needs.
	 *
	 * @param array<int, string> $args Positional arguments.
	 * @param array<string, string> $assoc_args Associative arguments.
	 */
	public function migrate( array $args, array $assoc_args ): void {
		$file = $args[0] ?? '';
		$fs   = $this->filesystem();
		if ( '' === $file || ! $fs->exists( $file ) ) {
			\WP_CLI::error( sprintf( 'File not found: %s', $file ) );
			return;
		}

		$explicit = array();
		if ( isset( $assoc_args['map'] ) && '' !== $assoc_args['map'] ) {
			$decoded = json_decode( (string) $assoc_args['map'], true );
			if ( ! is_array( $decoded ) ) {
				\WP_CLI::error( '--map must be a JSON object of legacy_login:wp_login pairs.' );
				return;
			}
			foreach ( $decoded as $legacy => $wp_login ) {
				if ( is_scalar( $wp_login ) ) {
					$explicit[ (string) $legacy ] = (string) $wp_login;
				}
			}
		}
		$create_missing = isset( $assoc_args['create-missing'] );
		$include        = isset( $assoc_args['include'] ) ? (string) $assoc_args['include'] : null;

		try {
			$dump = ( new LegacyDumpParser() )->parse_file( $file );
		} catch ( \Exception $e ) {
			\WP_CLI::error( 'Could not parse the SQL file: ' . $e->getMessage() );
			return;
		}

		$legacy_logins = array();
		foreach ( $dump->rows( 'webcal_user' ) as $row ) {
			$legacy_logins[] = (string) ( $row['cal_login'] ?? '' );
		}
		$initial_map = self::migration_initial_map(
			$legacy_logins,
			$explicit,
			$create_missing,
			static fn( string $login ): bool => false !== username_exists( $login )
		);

		$events = $dump->count( 'webcal_entry' );
		$mapped = count( array_filter( $initial_map, static fn( string $target ): bool => '' !== $target ) );

		if ( isset( $assoc_args['dry-run'] ) ) {
			\WP_CLI::log( sprintf( 'Dry run: %d events across %d legacy users; %d users would be imported.', $events, count( $legacy_logins ), $mapped ) );
			return;
		}

		global $wpdb;
		$pdo    = Container::get_instance()->get_pdo();
		$prefix = $wpdb->prefix;

		$tab = new LegacyMigrationTab( $pdo, $prefix );
		list( $user_map, $created, $notes, $created_ids ) = $tab->resolve_user_map( $initial_map, $dump );
		foreach ( $notes as $note ) {
			\WP_CLI::log( $note );
		}

		$importer = new LegacyMigrationImporter( $pdo, $prefix );
		try {
			$report = $importer->import( $dump, wp_timezone(), $user_map, self::migration_include_options( $include ) );
		} catch ( \Throwable $e ) {
			// Import rolled back the calendar data; remove the WordPress accounts
			// created for this run so a failure leaves nothing behind.
			$tab->delete_created_users( $created_ids );
			\WP_CLI::error( 'Migration failed; no data imported and any created accounts were removed: ' . $e->getMessage() );
			return;
		}

		if ( $created > 0 ) {
			\WP_CLI::log( sprintf( 'Created %d WordPress users (password-setup emails sent).', $created ) );
		}
		\WP_CLI::success(
			sprintf(
				'Imported %d events (%d duplicates skipped, %d skipped for unmapped users), %d categories.',
				(int) $report['imported'],
				(int) $report['duplicates'],
				(int) $report['skipped'],
				(int) $report['categories']
			)
		);
	}

	/**
	 * Build the initial legacy→WordPress login map for a migration.
	 *
	 * For each legacy login: use an explicit mapping if given; else auto-map to
	 * a WordPress account with the same login when one exists; else mark it
	 * `__create__` when $create_missing is set; else leave it empty (skip).
	 *
	 * @param list<string>          $legacy_logins Legacy `cal_login` values.
	 * @param array<string, string> $explicit      Explicit legacy→wp overrides.
	 * @param bool                  $create_missing Create accounts for unmatched users.
	 * @param callable(string):bool $login_exists  Whether a WordPress login exists.
	 * @return array<string, string> legacy login → target (wp login, `__create__`, or '').
	 */
	public static function migration_initial_map( array $legacy_logins, array $explicit, bool $create_missing, callable $login_exists ): array {
		$map = array();
		foreach ( $legacy_logins as $login ) {
			if ( '' === $login ) {
				continue;
			}
			if ( isset( $explicit[ $login ] ) && '' !== $explicit[ $login ] ) {
				$map[ $login ] = $explicit[ $login ];
			} elseif ( $login_exists( $login ) ) {
				$map[ $login ] = $login;
			} elseif ( $create_missing ) {
				$map[ $login ] = '__create__';
			} else {
				$map[ $login ] = '';
			}
		}
		return $map;
	}

	/**
	 * Translate an `--include` CSV into the importer's option flags.
	 *
	 * @param string|null $csv Comma-separated tokens, or null for "all".
	 * @return array{include_categories: bool, include_reminders: bool, include_layers: bool, include_remote_cals: bool, include_site_extras: bool}
	 */
	public static function migration_include_options( ?string $csv ): array {
		$all      = array( 'categories', 'reminders', 'layers', 'remote_cals', 'site_extras' );
		$selected = null === $csv ? $all : array_values( array_filter( array_map( 'trim', explode( ',', $csv ) ) ) );

		return array(
			'include_categories'  => in_array( 'categories', $selected, true ),
			'include_reminders'   => in_array( 'reminders', $selected, true ),
			'include_layers'      => in_array( 'layers', $selected, true ),
			'include_remote_cals' => in_array( 'remote_cals', $selected, true ),
			'include_site_extras' => in_array( 'site_extras', $selected, true ),
		);
	}

	/**
	 * Show recent audit log entries.
	 *
	 * ## OPTIONS
	 *
	 * [--days=<days>]
	 * : Number of days to look back. Default: 7.
	 *
	 * [--user=<login>]
	 * : Filter by user login.
	 *
	 * [--format=<format>]
	 * : Output format. Accepts: table, csv, json. Default: table.
	 *
	 * ## EXAMPLES
	 *
	 *     wp webcal audit-log
	 *     wp webcal audit-log --days=30 --user=admin
	 *     wp webcal audit-log --format=json
	 *
	 * @subcommand audit-log
	 */
	/**
	 * @psalm-suppress PossiblyUnusedMethod -- Registered via WP_CLI::add_command().
	 * @psalm-suppress UnusedParam -- WP-CLI mandates the $args parameter.
	 *
	 * @param array<int, string> $args Positional arguments.
	 * @param array<string, string> $assoc_args Associative arguments.
	 */
	public function audit_log( array $args, array $assoc_args ): void {
		$days   = isset( $assoc_args['days'] ) ? (int) $assoc_args['days'] : 7;
		$login  = $assoc_args['user'] ?? null;
		$format = $assoc_args['format'] ?? 'table';

		$container = Container::get_instance();
		/** @var \WebCalendar\Core\Application\Service\ActivityLogService $log_service */
		$log_service = $container->get( 'activity_log_service' );

		$now   = new DateTimeImmutable();
		$start = $now->modify( "-{$days} days" );
		$range = new DateRange( $start, $now );

		$entries = $log_service->getLogs( $range, $login );

		if ( empty( $entries ) ) {
			\WP_CLI::log( __( 'No audit log entries found.', 'agenticdaisy-calendar' ) );
			return;
		}

		$type_labels = [
			'C' => __( 'Create', 'agenticdaisy-calendar' ),
			'U' => __( 'Update', 'agenticdaisy-calendar' ),
			'A' => __( 'Approve', 'agenticdaisy-calendar' ),
			'R' => __( 'Reject', 'agenticdaisy-calendar' ),
			'M' => __( 'Notify', 'agenticdaisy-calendar' ),
			'E' => __( 'Reminder', 'agenticdaisy-calendar' ),
			'X' => __( 'Extra', 'agenticdaisy-calendar' ),
		];

		$rows = [];
		foreach ( $entries as $entry ) {
			$rows[] = [
				'date'     => $entry->date()->format( 'Y-m-d H:i:s' ),
				'user'     => $entry->login(),
				'action'   => $type_labels[ $entry->type()->value ],
				'event_id' => $entry->entryId(),
				'details'  => mb_substr( $entry->text(), 0, 60 ),
			];
		}

		\WP_CLI\Utils\format_items( $format, $rows, [ 'date', 'user', 'action', 'event_id', 'details' ] );
	}

	/**
	 * Initialise WP_Filesystem and return the global instance.
	 *
	 * Provides a thin seam so unit tests can substitute a test double
	 * without requiring a real WordPress filesystem. In WP-CLI context
	 * `WP_Filesystem` resolves to the "direct" backend, which is backed
	 * by native PHP file functions — the safe indirection the WordPress
	 * coding standards expect.
	 *
	 * @return \WP_Filesystem_Base
	 *
	 * @psalm-suppress UndefinedClass -- WP_Filesystem_Base is loaded by WordPress at runtime.
	 * @psalm-suppress PossiblyUnusedMethod -- Called by export() and import().
	 * @psalm-suppress MissingFile -- wp-admin/includes/file.php is available at runtime in WP-CLI.
	 */
	protected function filesystem() {
		if ( ! function_exists( 'WP_Filesystem' ) ) {
			require_once ABSPATH . 'wp-admin/includes/file.php';
		}
		WP_Filesystem();
		global $wp_filesystem;
		return $wp_filesystem;
	}
}
