<?php
declare(strict_types=1);

namespace WebCalendar\WP\License;

defined( 'ABSPATH' ) || exit;

/**
 * Handles licensing and feature gating.
 *
 * WordPress.org free edition: all features are unconditionally available.
 * The pro branch uses a separate implementation with Freemius tier checks.
 */
class License {

	/**
	 * License tiers.
	 */
	const FREE     = 'free';
	const STARTER  = 'starter';
	const BUSINESS = 'business';
	const AGENCY   = 'agency';

	public function get_tier(): string {
		return self::FREE;
	}

	public function set_tier( string $tier ): void {
		// No-op in free edition.
	}

	/**
	 * Check if a feature is available in the current tier.
	 *
	 * In the free edition, all features are unconditionally available.
	 *
	 * @param string $feature Feature identifier.
	 * @return bool
	 */
	public function is_feature_available( string $feature ): bool {
		return true;
	}
}
