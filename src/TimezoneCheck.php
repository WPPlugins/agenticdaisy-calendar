<?php
declare(strict_types=1);

namespace WebCalendar\WP;

defined( 'ABSPATH' ) || exit;

/**
 * Detects a site timezone that cannot observe daylight saving time.
 *
 * WordPress stores the timezone either as a named zone (`timezone_string`,
 * e.g. "America/New_York") or as a fixed UTC offset (`gmt_offset`, e.g. -5).
 * When `timezone_string` is empty, wp_timezone() synthesises a fixed-offset
 * zone, and a fixed offset has no DST rules.
 *
 * That matters here because Container passes wp_timezone() to the core
 * EventMapper, which rebases absolute iCal date-times (UTC "Z" or zoned
 * "TZID") into that zone before their wall-clock is written to the
 * timezone-naive webcal_* tables. With a fixed offset, every event in the
 * DST half of the year is stored an hour off, silently and permanently:
 * the wall-clock is baked in at import time, so correcting the setting
 * afterwards does not repair existing rows.
 *
 * We warn rather than correct, because the offset alone cannot identify the
 * intended zone: UTC-5 is America/New_York in winter, but also America/Bogota
 * all year round. Guessing would fix one site and corrupt the other.
 */
final class TimezoneCheck {

	/**
	 * True when the site timezone is a fixed UTC offset rather than a named zone.
	 *
	 * UTC+0 counts: a site in Europe/London left on "UTC+0" is wrong for half
	 * the year in exactly the same way a New York site on "UTC-5" is.
	 */
	public function is_fixed_offset(): bool {
		$tz_string = get_option( 'timezone_string', '' );

		return ! is_string( $tz_string ) || $tz_string === '';
	}

	/**
	 * The site's raw UTC offset, formatted the way WordPress labels it.
	 *
	 * e.g. -5 => "UTC-5", 5.5 => "UTC+5:30", 5.75 => "UTC+5:45".
	 */
	public function offset_label(): string {
		$raw    = get_option( 'gmt_offset', 0 );
		$offset = is_numeric( $raw ) ? (float) $raw : 0.0;

		$hours   = (int) $offset;
		$minutes = (int) round( abs( $offset - (float) $hours ) * 60.0 );
		$sign    = $offset < 0 ? '-' : '+';

		$label = sprintf( 'UTC%s%d', $sign, abs( $hours ) );

		if ( $minutes !== 0 ) {
			$label .= sprintf( ':%02d', $minutes );
		}

		return $label;
	}

	/**
	 * Human-readable description of the timezone events are interpreted in.
	 *
	 * Suitable for Site Health info and the import preview.
	 */
	public function effective_label(): string {
		if ( ! $this->is_fixed_offset() ) {
			$tz_string = get_option( 'timezone_string', '' );

			return is_string( $tz_string ) ? $tz_string : '';
		}

		return sprintf(
			/* translators: %s is a UTC offset such as "UTC-5". */
			__( '%s (fixed offset, no daylight saving)', 'agenticdaisy-calendar' ),
			$this->offset_label()
		);
	}

	/**
	 * The admin notice HTML, or an empty string when the timezone is a named zone.
	 */
	public function notice_html(): string {
		if ( ! $this->is_fixed_offset() ) {
			return '';
		}

		$message = sprintf(
			/* translators: %s is a UTC offset such as "UTC-5". */
			__( 'Your site timezone is set to a fixed offset (%s), which cannot follow daylight saving time. If your region observes daylight saving, imported event times will be off by an hour for part of the year.', 'agenticdaisy-calendar' ),
			$this->offset_label()
		);

		$remedy = __( 'Choose a city (for example "New York") instead of a UTC offset. Times already imported keep the offset they were saved with, so fix the setting before importing.', 'agenticdaisy-calendar' );

		$link_url  = admin_url( 'options-general.php' );
		$link_text = __( 'Open General Settings', 'agenticdaisy-calendar' );

		return sprintf(
			'<div class="notice notice-warning"><p><strong>%s</strong> %s</p><p>%s</p><p><a href="%s">%s</a></p></div>',
			esc_html__( 'Calendar timezone:', 'agenticdaisy-calendar' ),
			esc_html( $message ),
			esc_html( $remedy ),
			esc_url( $link_url ),
			esc_html( $link_text )
		);
	}

	/**
	 * Echo the admin notice. No output when the timezone is a named zone.
	 */
	public function render_notice(): void {
		// notice_html() escapes every interpolated value.
		echo $this->notice_html(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
	}
}
