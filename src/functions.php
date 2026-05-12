<?php
declare(strict_types=1);

/**
 * Global helper functions for WebCalendar.
 */

defined( 'ABSPATH' ) || exit;

/**
 * Check if a feature is available in the current license tier.
 *
 * In the free edition, all features are unconditionally available.
 *
 * @param string $feature Feature identifier.
 * @return bool
 */
function webcal_feature_available( string $feature ): bool {
	return true;
}

/**
 * Render an upgrade notice for a gated feature.
 *
 * No-op in the free edition — all features are available.
 *
 * @param string $feature Feature identifier.
 */
function webcal_upgrade_notice( string $feature ): void {
	// No-op: all features available in the WordPress.org free edition.
}
