<?php

declare (strict_types = 1);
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
    private const CACHE_TTL = 300;

    // 5 minutes
    /**
     * Delete the category list transient for the current user.
     */
    private function invalidate_cache() : void {
        $user_login = wp_get_current_user()->user_login;
        delete_transient( 'webcal_cats_' . md5( $user_login ) );
    }

    /**
     * Register the routes.
     */
    public function register_routes() : void {
        register_rest_route( $this->namespace, '/categories', [[
            'methods'             => 'GET',
            'callback'            => [$this, 'get_categories'],
            'permission_callback' => [$this, 'get_categories_permissions_check'],
        ], [
            'methods'             => 'POST',
            'callback'            => [$this, 'create_category'],
            'permission_callback' => [$this, 'manage_categories_permissions_check'],
            'args'                => [
                'name'  => $this->rest_arg_string( 100, true ),
                'color' => $this->rest_arg_hex_color(),
            ],
        ]] );
        $category_id_arg = [
            'id' => [
                'required'          => true,
                'type'              => 'integer',
                'sanitize_callback' => 'absint',
                'validate_callback' => static fn( $value ): bool => is_numeric( $value ) && (int) $value > 0,
            ],
        ];
        register_rest_route( $this->namespace, '/categories/(?P<id>\\d+)', [[
            'methods'             => 'PUT',
            'callback'            => [$this, 'update_category'],
            'permission_callback' => [$this, 'manage_categories_permissions_check'],
            'args'                => array_merge( $category_id_arg, [
                'owner' => $this->rest_arg_login(),
                'name'  => $this->rest_arg_string( 100, false ),
                'color' => $this->rest_arg_hex_color(),
            ] ),
        ], [
            'methods'             => 'DELETE',
            'callback'            => [$this, 'delete_category'],
            'permission_callback' => [$this, 'manage_categories_permissions_check'],
            'args'                => array_merge( $category_id_arg, [
                'owner' => $this->rest_arg_login(),
            ] ),
        ]] );
    }

    /**
     * Check permissions for managing categories.
     */
    public function manage_categories_permissions_check( WP_REST_Request $request ) : bool|\WP_Error {
        $rate_limit = $this->check_rate_limit();
        if ( is_wp_error( $rate_limit ) ) {
            return $rate_limit;
        }
        return $this->check_permission( 'webcal_can_manage_categories' );
    }

    /**
     * Check permissions for getting categories.
     */
    public function get_categories_permissions_check( WP_REST_Request $request ) : bool|\WP_Error {
        $rate_limit = $this->check_rate_limit();
        if ( is_wp_error( $rate_limit ) ) {
            return $rate_limit;
        }
        return $this->check_permission( 'webcal_can_view' );
    }

    /**
     * Get categories with colors and event counts.
     */
    public function get_categories( WP_REST_Request $request ) : WP_REST_Response|WP_Error {
        try {
            $user_login = wp_get_current_user()->user_login;
            $transient_key = 'webcal_cats_' . md5( $user_login );
            $cached = get_transient( $transient_key );
            if ( false !== $cached ) {
                return new WP_REST_Response($cached, 200);
            }
            $category_service = $this->container->get_category_service();
            $category_repo = $this->container->get_category_repository();
            $cats = $category_service->getCategoriesForUser( $user_login );
            $categories = [];
            foreach ( $cats as $cat ) {
                $categories[] = [
                    'id'          => $cat->id(),
                    'owner'       => $cat->owner() ?? '',
                    'name'        => $cat->name(),
                    'color'       => ( $cat->color() ?: '#0073aa' ),
                    'event_count' => $this->get_event_count_by_composite_key( $cat->id(), $cat->owner() ?? '' ),
                ];
            }
            set_transient( $transient_key, $categories, self::CACHE_TTL );
            return new WP_REST_Response($categories, 200);
        } catch ( \Exception $e ) {
            $this->get_logger()->error( 'REST Error in CategoriesController: ' . $e->getMessage() );
            return new WP_Error('webcal_error', $e->getMessage(), [
                'status' => 500,
            ]);
        }
    }

    /**
     * Create a category.
     */
    public function create_category( WP_REST_Request $request ) : WP_REST_Response|WP_Error {
        try {
            $category_service = $this->container->get_category_service();
            $category_repo = $this->container->get_category_repository();
            // Schema sanitizes via sanitize_text_field/sanitize_hex_color
            // (see register_routes(), WPORG-7.4); $this->str() stays as
            // PHPStan-Level-9-clean mixed→string coercion.
            $name = $this->str( $request->get_param( 'name' ) ?? '' );
            $color = $this->str( $request->get_param( 'color' ) ?? '#0073aa' );
            if ( empty( $name ) ) {
                return new WP_Error('webcal_invalid', __( 'Category name is required.', 'agenticdaisy-calendar' ), [
                    'status' => 400,
                ]);
            }
            $id = $category_repo->nextId();
            $category = new \WebCalendar\Core\Domain\Entity\Category(
                id: $id,
                owner: null,
                name: $name,
                color: $color
            );
            $category_service->createCategory( $category, $this->get_current_actor() );
            $this->invalidate_cache();
            return new WP_REST_Response([
                'id'          => $id,
                'owner'       => '',
                'name'        => $name,
                'color'       => $color,
                'event_count' => 0,
            ], 200);
        } catch ( \Exception $e ) {
            $this->get_logger()->error( 'REST Error in CategoriesController: ' . $e->getMessage() );
            return new WP_Error('webcal_error', $e->getMessage(), [
                'status' => 500,
            ]);
        }
    }

    /**
     * Update a category's name and/or color.
     */
    public function update_category( WP_REST_Request $request ) : WP_REST_Response|WP_Error {
        try {
            $category_service = $this->container->get_category_service();
            $category_repo = $this->container->get_category_repository();
            // Schema has already sanitized via sanitize_text_field /
            // sanitize_user / sanitize_hex_color (see register_routes(),
            // WPORG-7.4); $this->str/int stay for PHPStan narrowing.
            $id = $this->int( $request->get_param( 'id' ) );
            $owner = $this->str( $request->get_param( 'owner' ) ?? '' );
            $existing = $this->find_category_by_composite_key( $id, $owner );
            if ( !$existing ) {
                return new WP_Error('webcal_not_found', __( 'Category not found.', 'agenticdaisy-calendar' ), [
                    'status' => 404,
                ]);
            }
            $name = $this->str( $request->get_param( 'name' ) ?? '' );
            $color = $this->str( $request->get_param( 'color' ) ?? '' );
            $category = new \WebCalendar\Core\Domain\Entity\Category(
                id: $id,
                owner: $existing->owner(),
                name: ( $name ?: $existing->name() ),
                color: ( $color ?: $existing->color() ),
                enabled: $existing->isEnabled()
            );
            $category_service->updateCategory( $category, $this->get_current_actor() );
            $this->invalidate_cache();
            return new WP_REST_Response([
                'id'          => $category->id(),
                'owner'       => $category->owner() ?? '',
                'name'        => $category->name(),
                'color'       => ( $category->color() ?: '#0073aa' ),
                'event_count' => $this->get_event_count_by_composite_key( $id, $category->owner() ?? '' ),
            ], 200);
        } catch ( \Exception $e ) {
            $this->get_logger()->error( 'REST Error in CategoriesController: ' . $e->getMessage() );
            return new WP_Error('webcal_error', $e->getMessage(), [
                'status' => 500,
            ]);
        }
    }

    /**
     * Delete a category.
     */
    public function delete_category( WP_REST_Request $request ) : WP_REST_Response|WP_Error {
        try {
            // Schema sanitizes; $this->str/int stay for PHPStan narrowing.
            $id = $this->int( $request->get_param( 'id' ) );
            $owner = $this->str( $request->get_param( 'owner' ) ?? '' );
            $this->delete_category_by_composite_key( $id, $owner );
            $this->invalidate_cache();
            return new WP_REST_Response([
                'deleted' => true,
            ], 200);
        } catch ( \Exception $e ) {
            $this->get_logger()->error( 'REST Error in CategoriesController: ' . $e->getMessage() );
            return new WP_Error('webcal_error', $e->getMessage(), [
                'status' => 500,
            ]);
        }
    }

    /**
     * Merge multiple categories into a target category.
     *
     * Expects JSON body: { "target_id": int, "source_ids": int[] }
     */
    public function merge_categories( WP_REST_Request $request ) : WP_REST_Response|WP_Error {
        // Free build: the merge route is not registered (see register_routes),
        // so this is unreachable there. Generic guard with no licensing language.
        return new WP_Error('rest_no_route', __( 'No route was found matching the URL and request method.', 'agenticdaisy-calendar' ), [
            'status' => 404,
        ]);
    }

    /**
     * Find a category using the composite primary key (cat_id, cat_owner).
     *
     * Delegates to core's findByCompositeKey() — available since
     * webcalendar-core v4.3.0 (commit 215c2b5).
     *
     * @psalm-suppress UnusedMethod -- Invoked via $this-> within this file; Psalm misses some self-calls.
     */
    private function find_category_by_composite_key( int $id, string $owner ) : ?\WebCalendar\Core\Domain\Entity\Category {
        return $this->container->get_category_repository()->findByCompositeKey( $id, $owner );
    }

    /**
     * Delete a category using the composite primary key (cat_id, cat_owner).
     *
     * Delegates to core's deleteByCompositeKey() — available since
     * webcalendar-core v4.3.0 (commit 215c2b5).
     *
     * @psalm-suppress UnusedMethod -- Invoked via $this-> within this file; Psalm misses some self-calls.
     */
    private function delete_category_by_composite_key( int $id, string $owner ) : void {
        $this->container->get_category_repository()->deleteByCompositeKey( $id, $owner );
    }

    /**
     * Count events for a (cat_id, cat_owner) pair.
     *
     * Delegates to core's getEventCountByOwner() — available since
     * webcalendar-core v4.3.0 (commit 215c2b5).
     *
     * @psalm-suppress UnusedMethod -- Invoked via $this-> within this file; Psalm misses some self-calls.
     */
    private function get_event_count_by_composite_key( int $id, string $owner ) : int {
        return $this->container->get_category_repository()->getEventCountByOwner( $id, $owner );
    }

}
