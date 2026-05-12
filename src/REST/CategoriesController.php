<?php
declare(strict_types=1);

namespace WebCalendar\WP\REST;

defined( 'ABSPATH' ) || exit;

use WP_REST_Request;
use WP_REST_Response;
use WP_Error;
use WebCalendar\WP\Container;

/**
 * Controller for category-related REST API endpoints.
 */
class CategoriesController extends Controller {

	private const CACHE_TTL = 300; // 5 minutes

	/**
	 * Delete the category list transient for the current user.
	 */
	private function invalidate_cache(): void {
		$user_login = wp_get_current_user()->user_login;
		delete_transient( 'webcal_cats_' . md5( $user_login ) );
	}

	/**
	 * Register the routes.
	 */
	public function register_routes(): void {
		register_rest_route(
			$this->namespace,
			'/categories',
			[
				[
					'methods'             => 'GET',
					'callback'            => [ $this, 'get_categories' ],
					'permission_callback' => [ $this, 'get_categories_permissions_check' ],
				],
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'create_category' ],
					'permission_callback' => [ $this, 'manage_categories_permissions_check' ],
					'args'                => [
						'name'  => $this->rest_arg_string( 100, true ),
						'color' => $this->rest_arg_hex_color(),
					],
				],
			]
		);

		$category_id_arg = [
			'id' => [
				'required'          => true,
				'type'              => 'integer',
				'sanitize_callback' => 'absint',
				'validate_callback' => static fn( $value ): bool =>
					is_numeric( $value ) && (int) $value > 0,
			],
		];

		register_rest_route(
			$this->namespace,
			'/categories/(?P<id>\d+)',
			[
				[
					'methods'             => 'PUT',
					'callback'            => [ $this, 'update_category' ],
					'permission_callback' => [ $this, 'manage_categories_permissions_check' ],
					'args'                => array_merge(
						$category_id_arg,
						[
							'owner' => $this->rest_arg_login(),
							'name'  => $this->rest_arg_string( 100, false ),
							'color' => $this->rest_arg_hex_color(),
						]
					),
				],
				[
					'methods'             => 'DELETE',
					'callback'            => [ $this, 'delete_category' ],
					'permission_callback' => [ $this, 'manage_categories_permissions_check' ],
					'args'                => array_merge(
						$category_id_arg,
						[ 'owner' => $this->rest_arg_login() ]
					),
				],
			]
		);

		register_rest_route(
			$this->namespace,
			'/categories/merge',
			[
				[
					'methods'             => 'POST',
					'callback'            => [ $this, 'merge_categories' ],
					'permission_callback' => [ $this, 'manage_categories_permissions_check' ],
					'args'                => [
						'target_id'    => $this->rest_arg_positive_int( true ),
						'target_owner' => $this->rest_arg_login(),
						'sources'      => [
							'required'          => false,
							'type'              => 'array',
							'default'           => [],
							'sanitize_callback' => static fn( $v ): array => is_array( $v ) ? $v : [],
							'validate_callback' => static fn( $v ): bool => is_array( $v ) || $v === null,
						],
						'source_ids'   => [
							'required'          => false,
							'type'              => 'array',
							'default'           => [],
							'sanitize_callback' => static function ( $v ): array {
								if ( ! is_array( $v ) ) {
									return [];
								}
								$out = [];
								foreach ( $v as $item ) {
									$i = is_numeric( $item ) ? absint( $item ) : 0;
									if ( $i > 0 ) {
										$out[] = $i;
									}
								}
								return $out;
							},
							'validate_callback' => static fn( $v ): bool => is_array( $v ) || $v === null,
						],
					],
				],
			]
		);
	}

	/**
	 * Check permissions for managing categories.
	 */
	public function manage_categories_permissions_check( WP_REST_Request $request ): bool|\WP_Error {
		$rate_limit = $this->check_rate_limit();
		if ( is_wp_error( $rate_limit ) ) {
			return $rate_limit;
		}
		return $this->check_permission( 'webcal_can_manage_categories' );
	}

	/**
	 * Check permissions for getting categories.
	 */
	public function get_categories_permissions_check( WP_REST_Request $request ): bool|\WP_Error {
		$rate_limit = $this->check_rate_limit();
		if ( is_wp_error( $rate_limit ) ) {
			return $rate_limit;
		}
		return $this->check_permission( 'webcal_can_view' );
	}

	/**
	 * Get categories with colors and event counts.
	 */
	public function get_categories( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		try {
			$user_login    = wp_get_current_user()->user_login;
			$transient_key = 'webcal_cats_' . md5( $user_login );
			$cached        = get_transient( $transient_key );

			if ( false !== $cached ) {
				return new WP_REST_Response( $cached, 200 );
			}

			$category_service = $this->container->get_category_service();
			$category_repo    = $this->container->get_category_repository();
			$cats             = $category_service->getCategoriesForUser( $user_login );

			$categories = [];
			foreach ( $cats as $cat ) {
				$categories[] = [
					'id'          => $cat->id(),
					'owner'       => $cat->owner() ?? '',
					'name'        => $cat->name(),
					'color'       => $cat->color() ?: '#0073aa',
					'event_count' => $this->get_event_count_by_composite_key( $cat->id(), $cat->owner() ?? '' ),
				];
			}

			set_transient( $transient_key, $categories, self::CACHE_TTL );

			return new WP_REST_Response( $categories, 200 );
		} catch ( \Exception $e ) {
			$this->get_logger()->error( 'REST Error in CategoriesController: ' . $e->getMessage() );
			return new WP_Error( 'webcal_error', $e->getMessage(), [ 'status' => 500 ] );
		}
	}

	/**
	 * Create a category.
	 */
	public function create_category( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		try {
			$category_service = $this->container->get_category_service();
			$category_repo    = $this->container->get_category_repository();

			// Values come from the route's args schema (see register_routes()) —
			// WP's sanitize_params() has already run sanitize_text_field and
			// sanitize_hex_color. $this->str() stays as the PHPStan-Level-9
			// mixed→string coercion; WPORG-7.11 will narrow further via @var.
			$name  = $this->str( $request->get_param( 'name' ) ?? '' );
			$color = $this->str( $request->get_param( 'color' ) ?? '#0073aa' );

			if ( empty( $name ) ) {
				return new WP_Error( 'webcal_invalid', __( 'Category name is required.', 'agenticdaisy-calendar' ), [ 'status' => 400 ] );
			}

			$id = $category_repo->nextId();

			$category = new \WebCalendar\Core\Domain\Entity\Category(
				id: $id,
				owner: null,
				name: $name,
				color: $color,
			);

			$category_service->createCategory( $category, $this->get_current_actor() );
			$this->invalidate_cache();

			return new WP_REST_Response(
				[
					'id'          => $id,
					'owner'       => '',
					'name'        => $name,
					'color'       => $color,
					'event_count' => 0,
				],
				200
			);
		} catch ( \Exception $e ) {
			$this->get_logger()->error( 'REST Error in CategoriesController: ' . $e->getMessage() );
			return new WP_Error( 'webcal_error', $e->getMessage(), [ 'status' => 500 ] );
		}
	}

	/**
	 * Update a category's name and/or color.
	 */
	public function update_category( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		try {
			$category_service = $this->container->get_category_service();
			$category_repo    = $this->container->get_category_repository();

			// Schema has already sanitized via sanitize_text_field/
			// sanitize_user/sanitize_hex_color; $this->str()/$this->int()
			// stay for PHPStan-Level-9 mixed→narrow coercion.
			$id    = $this->int( $request->get_param( 'id' ) );
			$owner = $this->str( $request->get_param( 'owner' ) ?? '' );

			$existing = $this->find_category_by_composite_key( $id, $owner );

			if ( ! $existing ) {
				return new WP_Error( 'webcal_not_found', __( 'Category not found.', 'agenticdaisy-calendar' ), [ 'status' => 404 ] );
			}

			$name  = $this->str( $request->get_param( 'name' ) ?? '' );
			$color = $this->str( $request->get_param( 'color' ) ?? '' );

			$category = new \WebCalendar\Core\Domain\Entity\Category(
				id: $id,
				owner: $existing->owner(),
				name: $name ?: $existing->name(),
				color: $color ?: $existing->color(),
				enabled: $existing->isEnabled(),
			);

			$category_service->updateCategory( $category, $this->get_current_actor() );
			$this->invalidate_cache();

			return new WP_REST_Response(
				[
					'id'          => $category->id(),
					'owner'       => $category->owner() ?? '',
					'name'        => $category->name(),
					'color'       => $category->color() ?: '#0073aa',
					'event_count' => $this->get_event_count_by_composite_key( $id, $category->owner() ?? '' ),
				],
				200
			);
		} catch ( \Exception $e ) {
			$this->get_logger()->error( 'REST Error in CategoriesController: ' . $e->getMessage() );
			return new WP_Error( 'webcal_error', $e->getMessage(), [ 'status' => 500 ] );
		}
	}

	/**
	 * Delete a category.
	 */
	public function delete_category( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		try {
			// Schema sanitizes; $this->str/int stay for PHPStan narrowing.
			$id    = $this->int( $request->get_param( 'id' ) );
			$owner = $this->str( $request->get_param( 'owner' ) ?? '' );

			$this->delete_category_by_composite_key( $id, $owner );
			$this->invalidate_cache();

			return new WP_REST_Response( [ 'deleted' => true ], 200 );
		} catch ( \Exception $e ) {
			$this->get_logger()->error( 'REST Error in CategoriesController: ' . $e->getMessage() );
			return new WP_Error( 'webcal_error', $e->getMessage(), [ 'status' => 500 ] );
		}
	}

	/**
	 * Merge multiple categories into a target category.
	 *
	 * Expects JSON body: { "target_id": int, "source_ids": int[] }
	 */
	public function merge_categories( WP_REST_Request $request ): WP_REST_Response|WP_Error {
		if ( ! webcal_feature_available( 'category_merge' ) ) {
			return new WP_Error(
				'webcal_upgrade_required',
				__( 'Category merge requires a Business license or higher.', 'agenticdaisy-calendar' ),
				[
					'status'  => 403,
					'upgrade' => true,
				]
			);
		}

		try {
			$category_repo = $this->container->get_category_repository();
			$user_login    = wp_get_current_user()->user_login;

			// Schema sanitizes; $this->str/int stay for PHPStan narrowing.
			$target_id    = $this->int( $request->get_param( 'target_id' ) );
			$target_owner = $this->str( $request->get_param( 'target_owner' ) ?? '' );
			$sources      = $request->get_param( 'sources' );

			// Backward compatibility: accept old source_ids format (int[]).
			if ( ! is_array( $sources ) || empty( $sources ) ) {
				$source_ids = $request->get_param( 'source_ids' );
				if ( is_array( $source_ids ) && ! empty( $source_ids ) ) {
					$sources = array_map(
						fn( $id ) => [
							'id'    => $id,
							'owner' => '',
						],
						$source_ids
					);
				} else {
					return new WP_Error( 'webcal_invalid', __( 'Source categories are required.', 'agenticdaisy-calendar' ), [ 'status' => 400 ] );
				}
			}

			$target = $this->find_category_by_composite_key( $target_id, $target_owner );
			if ( ! $target ) {
				return new WP_Error( 'webcal_not_found', __( 'Target category not found.', 'agenticdaisy-calendar' ), [ 'status' => 404 ] );
			}

			$category_repo = $this->container->get_category_repository();

			foreach ( $sources as $source ) {
				$source_arr   = is_array( $source ) ? $source : [];
				$source_id    = $this->int( $source_arr['id'] ?? 0 );
				$source_owner = sanitize_text_field( $this->str( $source_arr['owner'] ?? '' ) );
				if ( $source_id === $target_id && $source_owner === $target_owner ) {
					continue;
				}

				// Core's hardened reassignEvents (v4.3.1, commit 7543f84)
				// handles the junction table move: self-merge guard, PK
				// pre-dedupe, split placeholders so ATTR_EMULATE_PREPARES=
				// false is safe, and a transaction wrapper. The legacy
				// cat_owner='' data was rewritten by
				// Database::migrate_empty_owner_junction_rows() at
				// DB_VERSION 1.4.0, so every junction row now carries a
				// real user login that core's scoping can match.
				$category_repo->reassignEvents( $source_id, $target_id, $user_login );
				$this->delete_category_by_composite_key( $source_id, $source_owner );
			}

			$this->invalidate_cache();

			return new WP_REST_Response(
				[
					'merged'      => true,
					'target_id'   => $target_id,
					'event_count' => $this->get_event_count_by_composite_key( $target_id, $target_owner ),
				],
				200
			);
		} catch ( \Exception $e ) {
			$this->get_logger()->error( 'REST Error in CategoriesController: ' . $e->getMessage() );
			return new WP_Error( 'webcal_error', $e->getMessage(), [ 'status' => 500 ] );
		}
	}

	/**
	 * Find a category using the composite primary key (cat_id, cat_owner).
	 *
	 * Delegates to core's findByCompositeKey() — available since
	 * webcalendar-core v4.3.0 (commit 215c2b5). Previous plugin releases
	 * bypassed core with $wpdb because core only had findById(int), which
	 * is ambiguous for the composite-key schema.
	 */
	/** @psalm-suppress UnusedMethod -- called via $this-> on lines 255 and 352; Psalm misses self-calls in some scopes */
	private function find_category_by_composite_key( int $id, string $owner ): ?\WebCalendar\Core\Domain\Entity\Category {
		return $this->container->get_category_repository()->findByCompositeKey( $id, $owner );
	}

	/**
	 * Delete a category using the composite primary key (cat_id, cat_owner).
	 *
	 * Delegates to core's deleteByCompositeKey() — available since
	 * webcalendar-core v4.3.0 (commit 215c2b5). Previous plugin releases
	 * bypassed core with $wpdb because core's delete(int) would otherwise
	 * wipe every row sharing the cat_id across different owners.
	 */
	/** @psalm-suppress UnusedMethod -- called via $this-> on lines 300 and 376 */
	private function delete_category_by_composite_key( int $id, string $owner ): void {
		$this->container->get_category_repository()->deleteByCompositeKey( $id, $owner );
	}

	/**
	 * Count events for a (cat_id, cat_owner) pair.
	 *
	 * Delegates to core's getEventCountByOwner() — available since
	 * webcalendar-core v4.3.0 (commit 215c2b5). Previous plugin releases
	 * bypassed core with $wpdb because core's getEventCount(int) aggregated
	 * across owners and inflated counts for shared cat_ids.
	 */
	/** @psalm-suppress UnusedMethod -- called via $this-> on lines 181, 281, and 385 */
	private function get_event_count_by_composite_key( int $id, string $owner ): int {
		return $this->container->get_category_repository()->getEventCountByOwner( $id, $owner );
	}
}
