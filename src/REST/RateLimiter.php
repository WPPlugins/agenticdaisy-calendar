<?php

declare(strict_types=1);

namespace WebCalendar\WP\REST;

defined( 'ABSPATH' ) || exit;

/**
 * Simple rate limiter using WordPress transients.
 */
class RateLimiter {

	/**
	 * Check if the rate limit has been exceeded for a given identifier.
	 *
	 * @param string $identifier Unique identifier (e.g., IP address).
	 * @param int    $limit      Maximum number of requests allowed.
	 * @param int    $period     Time period in seconds.
	 * @return bool True if limit exceeded, false otherwise.
	 */
	public function is_exceeded( string $identifier, int $limit = 60, int $period = 60 ): bool {
		$key  = 'webcal_rate_' . md5( $identifier );
		$data = get_transient( $key );
		$now  = time();

		if ( ! is_array( $data ) ) {
			$data = [
				'count' => 1,
				'reset' => $now + $period,
			];
			set_transient( $key, $data, $period );
			return false;
		}

		$reset = is_scalar( $data['reset'] ?? null ) ? (int) $data['reset'] : 0;
		if ( $now > $reset ) {
			$data = [
				'count' => 1,
				'reset' => $now + $period,
			];
			set_transient( $key, $data, $period );
			return false;
		}

		$count         = is_scalar( $data['count'] ?? null ) ? (int) $data['count'] : 0;
		$data['count'] = $count + 1;
		set_transient( $key, $data, $reset - $now );

		return ( $count + 1 ) > $limit;
	}

	/**
	 * Get the time remaining until the rate limit resets.
	 *
	 * @param string $identifier Unique identifier.
	 * @return int Seconds remaining.
	 */
	public function get_reset_time( string $identifier ): int {
		$key  = 'webcal_rate_' . md5( $identifier );
		$data = get_transient( $key );
		if ( ! is_array( $data ) ) {
			return 0;
		}
		$reset = is_scalar( $data['reset'] ?? null ) ? (int) $data['reset'] : 0;
		return max( 0, $reset - time() );
	}
}
