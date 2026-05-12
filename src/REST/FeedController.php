<?php
declare(strict_types=1);

namespace WebCalendar\WP\REST;

defined( 'ABSPATH' ) || exit;

use WP_REST_Request;
use WP_REST_Response;
use WP_Error;
use WebCalendar\WP\FeedTokenManager;
use WebCalendar\Core\Domain\ValueObject\DateRange;
use DateTimeImmutable;

/**
 * Controller for the public iCal subscription feed.
 */
class FeedController extends Controller {

	/**
	 * Register the public iCal subscription feed route.
	 *
	 * ## Why `permission_callback => '__return_true'` is intentional
	 *
	 * This endpoint is consumed by iCal clients — Google Calendar, Apple
	 * Calendar, Microsoft Outlook, Thunderbird. Those clients authenticate
	 * using the URL itself (plus an opaque per-user token for private
	 * feeds); they cannot send a WordPress `_wpnonce` or `X-WP-Nonce`
	 * header. A real `permission_callback` would reject every real-world
	 * subscription.
	 *
	 * Access control is enforced **inside `get_feed()`** instead:
	 *
	 * - Anonymous callers (no token): event query is restricted to
	 *   `access_level = 'P'` (public-only). No Private / Confidential
	 *   events leak.
	 * - Token callers: token is validated against
	 *   `FeedTokenManager::get_user_id_by_token()`. On match, the feed
	 *   is scoped to that WordPress user's calendar; on miss, the
	 *   request is rejected with 403.
	 *
	 * The route is **read-only** (`methods: GET`) — no state change is
	 * possible even with an unauthenticated request.
	 *
	 * Rate limiting (`Controller::check_rate_limit( 30 )`) runs inside
	 * `get_feed()` as a denial-of-service guard.
	 *
	 * See also: WordPress.org checklist §1.14, which permits
	 * `__return_true` on intentionally public read-only endpoints; and
	 * `COMPLIANCE_CLAUDE.md` Finding 6 (INFO).
	 */
	#[\Override]
	public function register_routes(): void {
		register_rest_route(
			$this->namespace,
			'/feed',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'get_feed' ],
					// Intentionally public — see register_routes() docblock
					// above. Access control is enforced inside get_feed().
					'permission_callback' => '__return_true',
					'args'                => [
						'token'    => [
							'required'          => false,
							'sanitize_callback' => 'sanitize_text_field',
						],
						'category' => [
							'required'          => false,
							'sanitize_callback' => 'absint',
						],
					],
				],
			]
		);
	}

	/**
	 * Serve the iCal subscription feed.
	 */
	public function get_feed( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		$rate_limit = $this->check_rate_limit( 30 );
		if ( is_wp_error( $rate_limit ) ) {
			return $rate_limit;
		}

		$token = $this->str( $request->get_param( 'token' ) );

		$user         = null;
		$access_level = 'P';

		if ( $token !== '' ) {
			$token_manager = $this->get_token_manager();
			$user_id       = $token_manager->get_user_id_by_token( $token );
			if ( $user_id === null ) {
				return new WP_Error(
					'rest_forbidden',
					__( 'Invalid feed token.', 'agenticdaisy-calendar' ),
					[ 'status' => 403 ]
				);
			}

			$user_repo = $this->container->get_user_repository();
			$wp_user   = get_userdata( $user_id );
			if ( $wp_user instanceof \WP_User ) {
				$user = $user_repo->findByLogin( $wp_user->user_login );
			}
			$access_level = null;
		}

		try {
			$event_service = $this->container->get_event_service();
			$export_svc    = $this->container->get_export_service();
			$category_repo = $this->container->get_category_repository();

			$past_months   = (int) apply_filters( 'webcal_feed_past_months', 1 );
			$future_months = (int) apply_filters( 'webcal_feed_future_months', 12 );

			$now   = new DateTimeImmutable();
			$range = new DateRange(
				$now->modify( "-{$past_months} months" ),
				$now->modify( "+{$future_months} months" )
			);

			$events = $event_service->getEventsInDateRange( $range, $user, $access_level );

			// Optional category filter
			$category_id = $this->int( $request->get_param( 'category' ) );
			if ( $category_id > 0 ) {
				$filtered = [];
				foreach ( $events as $event ) {
					$cats = $category_repo->getForEvent(
						$event->id(),
						$user !== null ? (string) $user->login() : $event->createdBy()
					);
					foreach ( $cats as $cat ) {
						if ( $cat->id() === $category_id ) {
							$filtered[] = $event;
							break;
						}
					}
				}
				$events = new \WebCalendar\Core\Domain\ValueObject\EventCollection( $filtered );
			}

			// Build category name map for export
			$category_map = [];
			foreach ( $events as $event ) {
				$event_id   = $event->id()->value();
				$categories = $category_repo->getForEvent(
					$event->id(),
					$user !== null ? (string) $user->login() : $event->createdBy()
				);
				if ( ! empty( $categories ) ) {
					$category_map[ $event_id ] = array_map( fn( $cat ) => $cat->name(), $categories );
				}
			}

			$ics = $export_svc->exportIcal( $events, $category_map );

			$this->send_headers( 'Content-Type: text/calendar; charset=utf-8' );
			$this->send_headers( 'Cache-Control: no-cache, must-revalidate, max-age=0' );
			$this->send_headers( 'X-Robots-Tag: noindex, nofollow' );
			// phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- ICS text/calendar output, not HTML
			echo $ics;
			if ( ! defined( 'PHPUNIT_RUNNING' ) ) {
				exit;
			}
			return new WP_REST_Response( null, 200 );
		} catch ( \Exception $e ) {
			$this->get_logger()->error( 'REST Error in FeedController (get_feed): ' . $e->getMessage() );
			return new WP_Error( 'webcal_error', $e->getMessage(), [ 'status' => 500 ] );
		}
	}

	/**
	 * Send HTTP headers.
	 *
	 * Extracted to allow mocking in tests.
	 *
	 * @param string $header Header string.
	 */
	protected function send_headers( string $header ): void {
		header( $header );
	}

	/**
	 * Get the token manager instance.
	 *
	 * Extracted as protected for test mockability.
	 */
	protected function get_token_manager(): FeedTokenManager {
		return new FeedTokenManager();
	}
}
