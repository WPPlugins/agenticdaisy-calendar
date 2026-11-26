<?php
declare(strict_types=1);

namespace WebCalendar\WP;

/**
 * Share links for an event, and which networks a site offers them on.
 *
 * Settings > Share On chooses among Facebook, X, LinkedIn, Bluesky and email
 * (some sites will not link to one network or another); every network is
 * offered until a site chooses. The event's page renders the links here; the
 * calendar popups build the same ones in src/shareLinks.js, from for_js().
 */
final class ShareLinks {

	public const OPTION = 'webcal_share_networks';

	/** Every network, in the order they are shown. Mirrors SHARE_NETWORKS in src/shareLinks.js. */
	public const NETWORKS = [ 'facebook', 'x', 'linkedin', 'bluesky', 'email' ];

	/**
	 * The networks this site offers, in display order.
	 *
	 * @return list<string>
	 */
	public static function enabled(): array {
		$stored = get_option( self::OPTION, null );
		return null === $stored || false === $stored ? self::NETWORKS : self::sanitize( $stored );
	}

	/**
	 * The site's choice as the comma-separated string the scripts read
	 * (wp_localize_script() casts values to strings).
	 */
	public static function for_js(): string {
		return implode( ',', self::enabled() );
	}

	/**
	 * Sanitize callback for the setting: known networks only, in display order.
	 *
	 * @param mixed $value An array from the settings form, or a comma-separated string.
	 * @return list<string>
	 */
	public static function sanitize( mixed $value ): array {
		if ( is_string( $value ) ) {
			$value = explode( ',', $value );
		}
		if ( ! is_array( $value ) ) {
			return [];
		}
		$chosen = array_map( static fn( $v ): string => is_scalar( $v ) ? trim( (string) $v ) : '', $value );
		return array_values( array_filter( self::NETWORKS, static fn( string $n ): bool => in_array( $n, $chosen, true ) ) );
	}

	/**
	 * The share link for one network ('' for one it does not know).
	 *
	 * @param string $network     One of NETWORKS.
	 * @param string $title       The event's name.
	 * @param string $url         The event's page.
	 * @param string $description A short description, for the email body.
	 */
	public static function url( string $network, string $title, string $url, string $description = '' ): string {
		$t = rawurlencode( $title );
		$u = rawurlencode( $url );
		switch ( $network ) {
			case 'facebook':
				return 'https://www.facebook.com/sharer/sharer.php?u=' . $u;
			case 'x':
				return 'https://x.com/intent/tweet?text=' . $t . '&url=' . $u;
			case 'linkedin':
				return 'https://www.linkedin.com/sharing/share-offsite/?url=' . $u;
			case 'bluesky':
				// One text field; Bluesky builds the preview card from the
				// link's Open Graph tags, which the event page already has.
				return 'https://bsky.app/intent/compose?text=' . rawurlencode( $title . ' ' . $url );
			case 'email':
				return 'mailto:?subject=' . $t . '&body=' . rawurlencode( $description ) . '%0A%0A' . $u;
			default:
				return '';
		}
	}

	/**
	 * The event page's Share section, or '' when there is nothing to offer.
	 *
	 * One line of markup: it is post content, and wpautop() wraps lines in
	 * paragraphs.
	 */
	public static function page_html( string $title, string $url, string $description ): string {
		$networks = self::enabled();
		if ( '' === $url || [] === $networks ) {
			return '';
		}
		$html = '<div class="webcal-single-event__share"><span style="font-size:11px;color:#787c82;text-transform:uppercase;letter-spacing:0.5px">' . esc_html( __( 'Share', 'agenticdaisy-calendar' ) ) . '</span>';
		foreach ( $networks as $network ) {
			[ $label, $aria, $icon ] = self::presentation( $network );
			$target                  = 'email' === $network ? '' : ' target="_blank" rel="noopener noreferrer"';
			$html                   .= '<a href="' . esc_url( self::url( $network, $title, $url, $description ) ) . '"' . $target
				. ' aria-label="' . esc_attr( $aria ) . '" title="' . esc_attr( $label ) . '">' . $icon . '</a>';
		}
		return $html . '</div>';
	}

	/**
	 * Name, accessible label and icon for a network's page link.
	 *
	 * @return array{0: string, 1: string, 2: string}
	 */
	private static function presentation( string $network ): array {
		$svg = static fn( string $path ): string => '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="' . $path . '"/></svg>';
		switch ( $network ) {
			case 'facebook':
				return [ 'Facebook', __( 'Share on Facebook', 'agenticdaisy-calendar' ), $svg( 'M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z' ) ];
			case 'x':
				return [ 'X', __( 'Share on X', 'agenticdaisy-calendar' ), $svg( 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z' ) ];
			case 'linkedin':
				return [ 'LinkedIn', __( 'Share on LinkedIn', 'agenticdaisy-calendar' ), $svg( 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z' ) ];
			case 'bluesky':
				return [ 'Bluesky', __( 'Share on Bluesky', 'agenticdaisy-calendar' ), $svg( 'M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.136-.02.275-.039.415-.056-.138.022-.276.04-.415.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 0 1-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.206-.659-.298-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.687 12 10.8Z' ) ];
			default:
				return [
					__( 'Email', 'agenticdaisy-calendar' ),
					__( 'Share via Email', 'agenticdaisy-calendar' ),
					'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>',
				];
		}
	}
}
