<?php

declare(strict_types=1);

namespace WebCalendar\WP\REST;

defined( 'ABSPATH' ) || exit;

use WP_REST_Request;
use WP_REST_Response;
use WP_Error;
use WebCalendar\WP\Container;
use WebCalendar\Core\Domain\Entity\Event;
use WebCalendar\Core\Domain\ValueObject\EventId;
use WebCalendar\Core\Domain\ValueObject\EventType;
use WebCalendar\Core\Domain\ValueObject\DateRange;
use WebCalendar\Core\Domain\ValueObject\EventScope;
use DateTimeImmutable;

/**
 * Controller for managing global holidays.
 */
class HolidaysController extends Controller {

	private const GLOBAL_CREATOR = '__holidays__';

	/**
	 * How many holidays one "delete all" request removes. Google's Jewish
	 * Holidays feed alone is about 1,300 events, and each delete is several
	 * queries, so the screen asks again until none are left rather than
	 * risk a host's request time limit on one big request.
	 */
	public const DELETE_BATCH = 200;

	/**
	 * Register the routes.
	 */
	public function register_routes(): void {
		register_rest_route(
			$this->namespace,
			'/holidays',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'get_holidays' ],
					'permission_callback' => [ $this, 'check_manage_permission' ],
				],
				[
					'methods'             => 'DELETE',
					'callback'            => [ $this, 'delete_all_holidays' ],
					'permission_callback' => [ $this, 'check_manage_permission' ],
				],
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'create_holiday' ],
					'permission_callback' => [ $this, 'check_manage_permission' ],
					'args'                => [
						'name' => $this->rest_arg_string( 200, true ),
						'date' => $this->rest_arg_iso_date( true ),
					],
				],
			]
		);

		register_rest_route(
			$this->namespace,
			'/holidays/sources',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'get_sources' ],
					'permission_callback' => [ $this, 'check_manage_permission' ],
				],
			]
		);

		$allowed_sources = [ 'nager', 'google', 'thunderbird' ];

		register_rest_route(
			$this->namespace,
			'/holidays/import',
			[
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'import_standard_holidays' ],
					'permission_callback' => [ $this, 'check_manage_permission' ],
					'args'                => [
						'source'  => [
							'required'          => true,
							'type'              => 'string',
							'default'           => 'nager',
							'enum'              => $allowed_sources,
							'sanitize_callback' => 'sanitize_text_field',
							'validate_callback' => static fn( $v ): bool =>
								is_string( $v ) && in_array( $v, $allowed_sources, true ),
						],
						'country' => [
							'required'          => false,
							'type'              => 'string',
							'default'           => 'US',
							'sanitize_callback' => 'sanitize_text_field',
							// A provider's own code: ISO "US" for Nager.Date, a word
							// such as "jewish" or "new_zealand" for Google. The
							// handler then checks it is one the provider offers.
							'validate_callback' => static fn( $v ): bool =>
								is_string( $v ) && preg_match( '/^[A-Za-z][A-Za-z_]{1,39}$/', $v ) === 1,
						],
						'year'    => [
							'required'          => false,
							'type'              => 'integer',
							'default'           => 0,
							'sanitize_callback' => 'absint',
							'validate_callback' => static function ( $v ): bool {
								if ( ! is_numeric( $v ) ) {
									return false;
								}
								$year = (int) $v;
								// 0 is the "use current year" sentinel handled by the handler.
								return $year === 0 || ( $year >= 1900 && $year <= 2200 );
							},
						],
					],
				],
			]
		);

		register_rest_route(
			$this->namespace,
			'/holidays/(?P<id>\d+)',
			[
				[
					'methods'             => 'DELETE',
					'callback'            => [ $this, 'delete_holiday' ],
					'permission_callback' => [ $this, 'check_manage_permission' ],
					'args'                => [
						'id' => [
							'required'          => true,
							'type'              => 'integer',
							'sanitize_callback' => 'absint',
							'validate_callback' => static fn( $v ): bool =>
								is_numeric( $v ) && (int) $v > 0,
						],
					],
				],
			]
		);
	}

	/**
	 * Check if user can manage holidays.
	 */
	public function check_manage_permission(): bool|\WP_Error {
		$rate_limit = $this->check_rate_limit();
		if ( is_wp_error( $rate_limit ) ) {
			return $rate_limit;
		}
		return $this->check_permission( 'webcal_can_manage_holidays' );
	}

	/**
	 * Get all global holidays.
	 */
	public function get_holidays( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		try {
			$event_service = $this->container->get_event_service();
			$transformer   = $this->container->get_event_transformer();

			// Every date, not a window around today: an import can reach a
			// decade either side (Google's feeds run 2021-2031), and a holiday
			// this screen does not list is one nobody can delete.
			$range = self::all_dates();

			// The holiday calendar, whole. Pinning to a creator is not an
			// access filter — an administrative scope still reads that
			// calendar's non-Public entries — which is what this holiday
			// management screen wants: a holiday saved as anything but Public
			// must still be listed here so it can be edited or removed.
			$events = $event_service->getEventsInDateRange(
				$range,
				EventScope::administrative()->limitedToUsers( [ self::GLOBAL_CREATOR ] )
			);

			$data = [];
			foreach ( $events as $event ) {
				$data[] = $transformer->transform_event( $event );
			}

			return new WP_REST_Response( $data, 200 );
		} catch ( \Exception $e ) {
			$this->get_logger()->error( 'REST Error in HolidaysController (get_holidays): ' . $e->getMessage() );
			return new WP_Error( 'webcal_error', $e->getMessage(), [ 'status' => 500 ] );
		}
	}

	/**
	 * Get available holiday sources and their countries.
	 */
	public function get_sources( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		try {
			$registry  = $this->container->get_holiday_provider_registry();
			$providers = $registry->get_providers();

			$data = [];
			foreach ( $providers as $provider ) {
				$countries = [];
				try {
					$raw = $provider->get_countries();
					foreach ( $raw as $code => $name ) {
						$countries[] = [
							'code' => $code,
							'name' => $name,
						];
					}
				} catch ( \RuntimeException $e ) {
					$this->get_logger()->warning( 'Failed to fetch countries for ' . $provider->get_id() . ': ' . $e->getMessage() );
				}

				$data[] = [
					'id'        => $provider->get_id(),
					'label'     => $provider->get_label(),
					'countries' => $countries,
				];
			}

			return new WP_REST_Response( $data, 200 );
		} catch ( \Exception $e ) {
			$this->get_logger()->error( 'REST Error in HolidaysController (get_sources): ' . $e->getMessage() );
			return new WP_Error( 'webcal_error', $e->getMessage(), [ 'status' => 500 ] );
		}
	}

	/**
	 * Create a new holiday.
	 */
	public function create_holiday( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		$params = $this->safe_params( $request );

		if ( empty( $params['name'] ) || empty( $params['date'] ) ) {
			return new WP_Error( 'missing_params', __( 'Name and date are required', 'agenticdaisy-calendar' ), [ 'status' => 400 ] );
		}

		try {
			$event_service = $this->container->get_event_service();
			$action_svc    = $this->container->get_event_action_service();

			// Schema sanitizes via sanitize_text_field / ISO-date validator
			// (see register_routes()); $this->str() stays for the PHPStan
			// Level 9 mixed→string coercion.
			$event = new Event(
				id: new EventId( 0 ),
				uid: \wp_generate_uuid4(),
				name: $this->str( $params['name'] ),
				description: '',
				location: '',
				start: new DateTimeImmutable( $this->str( $params['date'] ) ),
				duration: 1440, // All day
				createdBy: self::GLOBAL_CREATOR,
				type: EventType::EVENT,
				access: \WebCalendar\Core\Domain\ValueObject\AccessLevel::PUBLIC,
				recurrence: new \WebCalendar\Core\Domain\ValueObject\Recurrence(),
				allDay: true
			);

			// Holidays belong to the system user, not to whoever adds them.
			// Core refuses a non-admin creating an event owned by someone
			// else, which would fail a custom role granted
			// webcal_can_manage_holidays; the route has checked that already.
			$event_service->createEvent( $event, $this->holiday_system_user() );

			// Find it back to get ID
			$event_repo  = $this->container->get_event_repository();
			$saved_event = $event_repo->findByUid( $event->uid() );
			$event_id    = $saved_event ? $saved_event->id()->value() : 0;

			// The site's Holiday category, if it has one. Owned by the holidays
			// creator so the feed (which reads categories by event creator)
			// returns it for every viewer.
			$category_id = $this->holiday_category_id();
			if ( $event_id && $category_id > 0 ) {
				$action_svc->save_category( $event_id, $category_id, self::GLOBAL_CREATOR );
			}

			return new WP_REST_Response( [ 'id' => $event_id ], 201 );
		} catch ( \Exception $e ) {
			$this->get_logger()->error( 'REST Error in HolidaysController (create_holiday): ' . $e->getMessage() );
			return new WP_Error( 'webcal_error', $e->getMessage(), [ 'status' => 500 ] );
		}
	}

	/**
	 * Import holidays from a provider.
	 */
	public function import_standard_holidays( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		$params       = $this->safe_params( $request );
		$source       = $this->str( $params['source'] ?? 'nager' );
		$country      = $this->str( $params['country'] ?? 'US' );
		$year_param   = $this->int( $params['year'] ?? 0 );
		$current_year = (int) gmdate( 'Y' );
		$year         = $year_param <= 0 ? $current_year : $year_param;

		// Nager.Date returns single-year ICS; import 3 years when no year specified.
		$years_to_import = ( 'nager' === $source && $year_param <= 0 )
			? [ $year, $year + 1, $year + 2 ]
			: [ $year ];

		try {
			$registry = $this->container->get_holiday_provider_registry();
			$provider = $registry->get_provider( $source );

			if ( $provider === null ) {
				return new WP_Error(
					'webcal_unknown_source',
					// translators: %s is the holiday source name.
					sprintf( __( 'Unknown holiday source: %s', 'agenticdaisy-calendar' ), $source ),
					[ 'status' => 404 ]
				);
			}

			if ( ! array_key_exists( $country, $provider->get_countries() ) ) {
				return new WP_Error(
					'webcal_unknown_country',
					// translators: 1: holiday calendar code, 2: holiday source name.
					sprintf( __( 'Unknown holiday calendar "%1$s" for %2$s.', 'agenticdaisy-calendar' ), $country, $provider->get_label() ),
					[ 'status' => 400 ]
				);
			}

			// Fetch all ICS content before touching import services — a
			// RuntimeException here returns 502 without needing the services.
			$ics_list = [];
			foreach ( $years_to_import as $import_year ) {
				$ics_list[] = $provider->fetch_holidays( $country, $import_year );
			}

			$import_svc = $this->container->get_import_service();
			$action_svc = $this->container->get_event_action_service();
			$event_repo = $this->container->get_event_repository();

			$system_user = $this->holiday_system_user();

			$imported = 0;
			foreach ( $ics_list as $ics ) {
				$imported += $import_svc->importIcal( $ics, $system_user )->importedCount;
			}

			// Post-process: file the holidays under the site's Holiday category,
			// when it has one.
			$category_id = $this->holiday_category_id();
			if ( $category_id > 0 ) {
				$events = $event_repo->findByDateRange(
					self::all_dates(),
					EventScope::administrative()->limitedToUsers( [ self::GLOBAL_CREATOR ] )
				);
				foreach ( $events as $event ) {
					$action_svc->save_category( $event->id()->value(), $category_id, self::GLOBAL_CREATOR );
				}
			}

			return new WP_REST_Response(
				[
					'success'  => true,
					'source'   => $source,
					'country'  => $country,
					'years'    => $years_to_import,
					// What the feed covered, which for Google is a decade
					// rather than the year asked for: the screen says so.
					'imported' => $imported,
					'span'     => self::years_spanned( $ics_list ),
				],
				200
			);
		} catch ( \RuntimeException $e ) {
			$this->get_logger()->error( 'Holiday import fetch failed: ' . $e->getMessage() );
			return new WP_Error(
				'webcal_fetch_error',
				$e->getMessage(),
				[ 'status' => 502 ]
			);
		} catch ( \Exception $e ) {
			$this->get_logger()->error( 'Standard Holiday Import failed: ' . $e->getMessage() );
			return new WP_Error( 'webcal_error', $e->getMessage(), [ 'status' => 500 ] );
		}
	}

	/**
	 * Delete every holiday, a batch at a time.
	 *
	 * Removes up to DELETE_BATCH holidays and says how many are left; the
	 * Holidays screen calls again until none are. Each one goes through
	 * EventService like a single delete does, so permissions, side tables
	 * and the audit trail are the same. Only the holiday calendar is read,
	 * so no other event can be touched.
	 *
	 * @psalm-suppress PossiblyUnusedMethod, PossiblyUnusedParam -- A REST
	 *                 callback, reached only through the route registry; the
	 *                 request is part of that signature.
	 */
	public function delete_all_holidays( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		try {
			$event_service = $this->container->get_event_service();
			$events        = $event_service->getEventsInDateRange(
				self::all_dates(),
				EventScope::administrative()->limitedToUsers( [ self::GLOBAL_CREATOR ] )
			);

			$actor   = $this->get_current_actor();
			$deleted = 0;
			$failed  = 0;
			$total   = 0;
			foreach ( $events as $event ) {
				++$total;
				if ( $deleted + $failed >= self::DELETE_BATCH || self::GLOBAL_CREATOR !== $event->createdBy() ) {
					continue;
				}
				$id = $event->id()->value();
				try {
					$event_service->deleteEvent( new EventId( $id ), $actor );
					\WebCalendar\WP\Database\EventSideData::purge( $id );
					++$deleted;
				} catch ( \DomainException $e ) {
					// Gone already, or refused: count it so the screen stops
					// asking rather than retrying the same one forever.
					++$failed;
				}
			}

			return new WP_REST_Response(
				[
					'deleted'   => $deleted,
					'failed'    => $failed,
					'remaining' => max( 0, $total - $deleted ),
				],
				200
			);
		} catch ( \Exception $e ) {
			$this->get_logger()->error( 'REST Error in HolidaysController (delete_all_holidays): ' . $e->getMessage() );
			return new WP_Error( 'webcal_error', $e->getMessage(), [ 'status' => 500 ] );
		}
	}

	/**
	 * The site-wide category named "Holiday", or 0 when there is none.
	 *
	 * By name, not by id: the plugin creates it as id 3 on a new install, but
	 * a site that renamed or deleted it has something else there, and every
	 * holiday used to land in that ("Special Friends Meeting Events", on
	 * wordpress.org). No Holiday category means uncategorized holidays.
	 *
	 * @psalm-suppress UnusedMethod -- Invoked via $this-> within this file; Psalm misses some self-calls.
	 */
	private function holiday_category_id(): int {
		$category = $this->container->get_category_repository()->findByName(
			\WebCalendar\WP\Database\CategoryAssignments::HOLIDAY_CATEGORY_NAME,
			''
		);

		return null === $category ? 0 : $category->id();
	}

	/**
	 * Every date a holiday can have.
	 *
	 * @psalm-suppress UnusedMethod -- Invoked via self:: within this file; Psalm misses some self-calls.
	 */
	private static function all_dates(): DateRange {
		return new DateRange( new DateTimeImmutable( '1900-01-01' ), new DateTimeImmutable( '2200-12-31' ) );
	}

	/**
	 * The first and last year the fetched feeds have events in.
	 *
	 * @param list<string> $ics_list Feed contents.
	 * @return list<int> [first, last], or [] when the feeds have no events.
	 *
	 * @psalm-suppress UnusedMethod -- Invoked via self:: within this file; Psalm misses some self-calls.
	 */
	private static function years_spanned( array $ics_list ): array {
		$years = [];
		foreach ( $ics_list as $ics ) {
			if ( preg_match_all( '/^DTSTART[^:\r\n]*:(\d{4})/m', $ics, $m ) ) {
				foreach ( $m[1] as $year ) {
					$years[] = (int) $year;
				}
			}
		}

		return [] === $years ? [] : [ min( $years ), max( $years ) ];
	}

	/**
	 * Virtual system user that owns global holidays.
	 *
	 * @return \WebCalendar\Core\Domain\Entity\User
	 *
	 * @psalm-suppress UnusedMethod -- Invoked via $this-> within this file; Psalm misses some self-calls.
	 */
	private function holiday_system_user(): \WebCalendar\Core\Domain\Entity\User {
		return new \WebCalendar\Core\Domain\Entity\User(
			login: self::GLOBAL_CREATOR,
			firstName: 'System',
			lastName: 'Calendar',
			email: 'system@example.com',
			isAdmin: true,
			isEnabled: true
		);
	}

	/**
	 * Delete a holiday.
	 */
	public function delete_holiday( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		$id = $this->int( $request->get_param( 'id' ) );

		try {
			$event_service = $this->container->get_event_service();
			$event_service->deleteEvent( new EventId( $id ), $this->get_current_actor() );
			\WebCalendar\WP\Database\EventSideData::purge( $id );

			return new WP_REST_Response( null, 204 );
		} catch ( \DomainException $e ) {
			return $this->delete_refused( $e );
		} catch ( \Exception $e ) {
			$this->get_logger()->error( 'REST Error in HolidaysController (delete_holiday): ' . $e->getMessage() );
			return new WP_Error( 'webcal_error', $e->getMessage(), [ 'status' => 500 ] );
		}
	}
}
