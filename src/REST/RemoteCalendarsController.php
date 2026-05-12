<?php

declare(strict_types=1);

namespace WebCalendar\WP\REST;

defined( 'ABSPATH' ) || exit;

use WP_REST_Request;
use WP_REST_Response;
use WP_Error;
use WebCalendar\Core\Domain\Entity\Layer;
use WebCalendar\Core\Domain\Entity\Resource;
use WebCalendar\WP\Container;

/**
 * Controller for remote calendar management via REST API.
 */
class RemoteCalendarsController extends Controller {

	/**
	 * Register the routes.
	 */
	public function register_routes(): void {
		// Slug shape for the `login` identifier. Same convention as
		// SharedCalendarsController: 1–60 chars of [a-zA-Z0-9_-].
		$slug_arg = [
			'required'          => true,
			'type'              => 'string',
			'sanitize_callback' => static function ( $v ): string {
				if ( ! is_string( $v ) ) {
					return '';
				}
				$s = (string) preg_replace( '/[^a-zA-Z0-9_\-]/', '', $v );
				return strlen( $s ) > 60 ? substr( $s, 0, 60 ) : $s;
			},
			'validate_callback' => static function ( $v ): bool {
				return is_string( $v ) && preg_match( '/^[a-zA-Z0-9_\-]{1,60}$/', $v ) === 1;
			},
		];

		// URL arg: require http(s) and a syntactically-valid URL. The
		// handler layer additionally runs wp_http_validate_url() (which
		// blocks private-network hosts); pair of guards matches the
		// WPORG-8 SSRF hardening on wp_safe_remote_get().
		$url_arg = static function ( bool $required ) {
			return [
				'required'          => $required,
				'type'              => 'string',
				'sanitize_callback' => 'esc_url_raw',
				'validate_callback' => static function ( $v ): bool {
					if ( ! is_string( $v ) || $v === '' ) {
						return false;
					}
					if ( filter_var( $v, FILTER_VALIDATE_URL ) === false ) {
						return false;
					}
					$scheme = wp_parse_url( $v, PHP_URL_SCHEME );
					return in_array( $scheme, [ 'http', 'https' ], true );
				},
			];
		};

		register_rest_route(
			$this->namespace,
			'/remote-calendars',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'get_items' ],
					'permission_callback' => [ $this, 'check_manage_permission' ],
				],
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'create_item' ],
					'permission_callback' => [ $this, 'check_manage_permission' ],
					'args'                => [
						'login' => $slug_arg,
						'name'  => $this->rest_arg_string( 200, true ),
						'url'   => $url_arg( true ),
					],
				],
			]
		);

		register_rest_route(
			$this->namespace,
			'/remote-calendars/(?P<login>[a-zA-Z0-9_\-]+)',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'get_item' ],
					'permission_callback' => [ $this, 'check_manage_permission' ],
				],
				[
					'methods'             => 'PUT',
					'callback'            => [ $this, 'update_item' ],
					'permission_callback' => [ $this, 'check_manage_permission' ],
					'args'                => [
						'login' => $slug_arg,
						'name'  => $this->rest_arg_string( 200, false ),
						'url'   => $url_arg( false ),
					],
				],
				[
					'methods'             => 'DELETE',
					'callback'            => [ $this, 'delete_item' ],
					'permission_callback' => [ $this, 'check_manage_permission' ],
					'args'                => [
						'login' => $slug_arg,
					],
				],
			]
		);

		register_rest_route(
			$this->namespace,
			'/remote-calendars/(?P<login>[a-zA-Z0-9_\-]+)/sync',
			[
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'sync_item' ],
					'permission_callback' => [ $this, 'check_manage_permission' ],
					'args'                => [
						'login' => $slug_arg,
					],
				],
			]
		);
	}

	/**
	 * Check if user can manage remote calendars.
	 */
	public function check_manage_permission(): bool|\WP_Error {
		if ( ! webcal_feature_available( 'remote_calendars' ) ) {
			return new \WP_Error(
				'webcal_upgrade_required',
				__( 'Remote calendar sync requires a Starter license or higher.', 'agenticdaisy-calendar' ),
				[
					'status'  => 403,
					'upgrade' => true,
				]
			);
		}

		$rate_limit = $this->check_rate_limit();
		if ( is_wp_error( $rate_limit ) ) {
			return $rate_limit;
		}
		return current_user_can( 'webcal_can_import' );
	}

	/**
	 * Get all remote calendars.
	 *
	 * @param \WP_REST_Request $request REST request.
	 * @return \WP_REST_Response
	 */
	public function get_items( $request ): WP_REST_Response {
		$repo      = $this->container->get_resource_repository();
		$resources = $repo->findAll();
		$data      = [];

		foreach ( $resources as $resource ) {
			if ( ! empty( $resource->url() ) ) {
				$data[] = $this->prepare_resource_for_response( $resource );
			}
		}

		return new WP_REST_Response( $data, 200 );
	}

	/**
	 * Get a single remote calendar.
	 *
	 * @psalm-suppress PossiblyUnusedMethod -- registered as REST route handler
	 * @param \WP_REST_Request $request REST request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function get_item( $request ): WP_REST_Response|WP_Error {
		/** @var \WP_REST_Request $request */
		$login    = $this->str( $request->get_param( 'login' ) );
		$repo     = $this->container->get_resource_repository();
		$resource = $repo->findByLogin( $login );

		if ( ! $resource || empty( $resource->url() ) ) {
			return new WP_Error( 'not_found', __( 'Calendar not found', 'agenticdaisy-calendar' ), [ 'status' => 404 ] );
		}

		return new WP_REST_Response( $this->prepare_resource_for_response( $resource ), 200 );
	}

	/**
	 * Create a new remote calendar.
	 *
	 * @param \WP_REST_Request $request REST request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function create_item( $request ): WP_REST_Response|WP_Error {
		/** @var \WP_REST_Request $request */
		$login = $this->str( $request->get_param( 'login' ) );
		$name  = $this->str( $request->get_param( 'name' ) );
		$url   = $this->str( $request->get_param( 'url' ) );

		if ( empty( $login ) || empty( $name ) || empty( $url ) ) {
			return new WP_Error( 'missing_params', __( 'Missing required parameters', 'agenticdaisy-calendar' ), [ 'status' => 400 ] );
		}

		$validated_url = $this->validate_remote_url( $url );
		if ( is_wp_error( $validated_url ) ) {
			return $validated_url;
		}

		$repo = $this->container->get_resource_repository();
		if ( $repo->findByLogin( $login ) ) {
			return new WP_Error( 'duplicate_login', __( 'Calendar ID already exists', 'agenticdaisy-calendar' ), [ 'status' => 400 ] );
		}

		$resource = new Resource(
			login: $login,
			name: $name,
			admin: wp_get_current_user()->user_login,
			isPublic: true,
			url: (string) $validated_url
		);

		$repo->save( $resource );

		// Auto-create a layer so the remote calendar appears with a color
		$current_login = wp_get_current_user()->user_login;
		$layer_service = $this->container->get_layer_service();
		$layer         = new Layer(
			id: 0,
			owner: $current_login,
			layerUser: $login,
			color: '#0073aa',
			showDuplicates: false,
		);
		$layer_service->addLayer( $layer );

		return new WP_REST_Response( $this->prepare_resource_for_response( $resource ), 201 );
	}

	/**
	 * Update a remote calendar.
	 *
	 * @param \WP_REST_Request $request REST request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function update_item( $request ): WP_REST_Response|WP_Error {
		/** @var \WP_REST_Request $request */
		$login    = $this->str( $request->get_param( 'login' ) );
		$repo     = $this->container->get_resource_repository();
		$existing = $repo->findByLogin( $login );

		if ( ! $existing ) {
			return new WP_Error( 'not_found', __( 'Calendar not found', 'agenticdaisy-calendar' ), [ 'status' => 404 ] );
		}

		$url           = $this->str( $request->get_param( 'url' ) ?? $existing->url() );
		$validated_url = $this->validate_remote_url( $url );
		if ( is_wp_error( $validated_url ) ) {
			return $validated_url;
		}

		$resource = new Resource(
			login: $login,
			name: $this->str( $request->get_param( 'name' ) ?? $existing->name() ),
			admin: $existing->admin(),
			isPublic: true,
			url: (string) $validated_url
		);

		$repo->save( $resource );

		return new WP_REST_Response( $this->prepare_resource_for_response( $resource ), 200 );
	}

	/**
	 * Delete a remote calendar and its events.
	 *
	 * @param \WP_REST_Request $request REST request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function delete_item( $request ): WP_REST_Response|WP_Error {
		/** @var \WP_REST_Request $request */
		$login = $this->str( $request->get_param( 'login' ) );
		$repo  = $this->container->get_resource_repository();

		if ( ! $repo->findByLogin( $login ) ) {
			return new WP_Error( 'not_found', __( 'Calendar not found', 'agenticdaisy-calendar' ), [ 'status' => 404 ] );
		}

		$service = $this->container->get_remote_calendar_service();
		$service->deleteCalendar( $login );

		return new WP_REST_Response( [ 'deleted' => true ], 200 );
	}

	/**
	 * Sync a remote calendar manually.
	 *
	 * @psalm-suppress PossiblyUnusedParam -- $request used for get_param()
	 * @param \WP_REST_Request $request REST request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function sync_item( $request ): WP_REST_Response|WP_Error {
		/** @var \WP_REST_Request $request */
		$login = $this->str( $request->get_param( 'login' ) );

		$transient_key = 'webcal_sync_limit_' . $login;
		if ( get_transient( $transient_key ) ) {
			return new WP_Error( 'rate_limit', __( 'Please wait before syncing this calendar again.', 'agenticdaisy-calendar' ), [ 'status' => 429 ] );
		}

		$repo     = $this->container->get_resource_repository();
		$resource = $repo->findByLogin( $login );

		if ( ! $resource ) {
			return new WP_Error( 'not_found', __( 'Calendar not found', 'agenticdaisy-calendar' ), [ 'status' => 404 ] );
		}

		try {
			$sync_service = $this->container->get_remote_calendar_service();
			$sync_service->sync_calendar( $resource );

			set_transient( $transient_key, true, 5 * MINUTE_IN_SECONDS );

			return new WP_REST_Response( [ 'success' => true ], 200 );
		} catch ( \Exception $e ) {
			return new WP_Error( 'sync_failed', $e->getMessage(), [ 'status' => 500 ] );
		}
	}

	/**
	 * Validate a remote calendar URL.
	 *
	 * @param string $url The URL to validate.
	 * @return string|WP_Error Validated URL or WP_Error.
	 */
	private function validate_remote_url( string $url ): string|WP_Error {
		$validated_url = wp_http_validate_url( $url );

		if ( ! $validated_url ) {
			return new WP_Error( 'invalid_url', __( 'Invalid or prohibited URL', 'agenticdaisy-calendar' ), [ 'status' => 400 ] );
		}

		$scheme = (string) wp_parse_url( $validated_url, PHP_URL_SCHEME );
		if ( ! in_array( $scheme, [ 'http', 'https' ], true ) ) {
			return new WP_Error( 'invalid_scheme', __( 'Only http and https protocols are allowed', 'agenticdaisy-calendar' ), [ 'status' => 400 ] );
		}

		return (string) $validated_url;
	}

	/**
	 * Prepare resource for JSON response.
	 *
	 * @param Resource $resource The resource entity.
	 * @return array<string, mixed>
	 */
	private function prepare_resource_for_response( Resource $resource ): array {
		return [
			'login'    => $resource->login(),
			'name'     => esc_html( $resource->name() ),
			'url'      => esc_url_raw( (string) $resource->url() ),
			'isPublic' => $resource->isPublic(),
			'admin'    => $resource->admin(),
		];
	}
}
