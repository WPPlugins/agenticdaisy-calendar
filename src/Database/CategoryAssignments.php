<?php
declare(strict_types=1);

namespace WebCalendar\WP\Database;

defined( 'ABSPATH' ) || exit;

/**
 * Event-to-category rows that outlive the category they point at.
 *
 * Core's category delete removes the category row and nothing else, and a
 * new category takes the id MAX(cat_id)+1. So when the newest category was
 * deleted, the next one anybody created took its id and every event still
 * filed under it: on wordpress.org a site's holidays turned up in "Special
 * Friends Meeting Events". Every category delete path calls purge_deleted().
 */
final class CategoryAssignments {

	/**
	 * The category holidays go in, by name. The plugin creates it on a new
	 * install; a site without one gets uncategorized holidays rather than
	 * whatever category happens to have its id.
	 */
	public const HOLIDAY_CATEGORY_NAME = 'Holiday';

	/**
	 * After a category is deleted, remove the event rows that pointed at it.
	 *
	 * Ids are unique across owners in practice (MAX+1), but the key is
	 * (id, owner); while another category still has this id, its rows stay.
	 *
	 * @psalm-suppress PossiblyUnusedMethod -- Called from CategoriesController's
	 *                 delete paths, which Psalm reaches only through the REST
	 *                 API's callback registry.
	 */
	public static function purge_deleted( int $cat_id ): void {
		global $wpdb;

		/** @psalm-suppress TooManyArguments -- wpdb::prepare is variadic; Psalm stub is fixed-arity. */
		$sql = $wpdb->prepare(
			'DELETE FROM %i WHERE cat_id = %d AND NOT EXISTS (SELECT 1 FROM %i WHERE cat_id = %d)',
			$wpdb->prefix . 'webcal_entry_categories',
			$cat_id,
			$wpdb->prefix . 'webcal_categories',
			$cat_id
		);
		if ( is_string( $sql ) ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared -- Plugin table, prepared above; nothing to cache on delete.
			$wpdb->query( $sql );
		}
	}

	/**
	 * Remove event rows whose category no longer exists.
	 *
	 * Left by deletes before purge_deleted() existed. Run once on upgrade, so
	 * the next category created cannot inherit them.
	 *
	 * @param \wpdb $wpdb WordPress database object.
	 */
	public static function purge_orphans( $wpdb ): void {
		/** @psalm-suppress TooManyArguments -- wpdb::prepare is variadic; Psalm stub is fixed-arity. */
		$sql = $wpdb->prepare(
			'DELETE ec FROM %i AS ec LEFT JOIN %i AS c ON c.cat_id = ec.cat_id WHERE c.cat_id IS NULL',
			$wpdb->prefix . 'webcal_entry_categories',
			$wpdb->prefix . 'webcal_categories'
		);
		if ( is_string( $sql ) ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared -- Plugin tables, prepared above; one-time migration.
			$wpdb->query( $sql );
		}
	}

	/**
	 * Take holidays out of every category but the site's "Holiday" one.
	 *
	 * Every holiday used to be put in category id 3, the id the plugin
	 * gives "Holiday" on a new install, whatever that id held on the site.
	 * Tags are left alone: holidays never got one by mistake.
	 *
	 * @param \wpdb $wpdb WordPress database object.
	 */
	public static function remove_misfiled_holiday_categories( $wpdb ): void {
		$categories = $wpdb->prefix . 'webcal_categories';
		/** @psalm-suppress TooManyArguments -- wpdb::prepare is variadic; Psalm stub is fixed-arity. */
		$sql = $wpdb->prepare(
			'DELETE ec FROM %i AS ec
			 JOIN %i AS e ON e.cal_id = ec.cal_id
			 WHERE e.cal_create_by = %s
			   AND NOT EXISTS (
			     SELECT 1 FROM %i AS c
			      WHERE c.cat_id = ec.cat_id
			        AND (
			          COALESCE(c.cat_is_tag, %s) = %s
			          OR ( c.cat_owner = %s AND LOWER(c.cat_name) = LOWER(%s) )
			        )
			   )',
			$wpdb->prefix . 'webcal_entry_categories',
			$wpdb->prefix . 'webcal_entry',
			'__holidays__',
			$categories,
			'N',
			'Y',
			'',
			self::HOLIDAY_CATEGORY_NAME
		);
		if ( is_string( $sql ) ) {
			// phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching, WordPress.DB.PreparedSQL.NotPrepared -- Plugin tables, prepared above; one-time migration.
			$wpdb->query( $sql );
		}
	}
}
