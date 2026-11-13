<?php
declare(strict_types=1);

namespace WebCalendar\WP;

defined( 'ABSPATH' ) || exit;

use WebCalendar\Core\Domain\Entity\Event;
use WebCalendar\Core\Domain\ValueObject\EventId;
use WebCalendar\WP\Security\EventEditPermission;
use WebCalendar\WP\Security\EventVisibility;
use WebCalendar\WP\Security\ExpansionWindow;

/**
 * Renders virtual single event pages at /webcalendar/event/{id}-{slug}/.
 *
 * Injects a virtual WP_Post into the main query so WordPress renders event
 * pages through the active theme's page template (block or classic). Outputs
 * Schema.org Event JSON-LD and Open Graph meta tags for SEO and social sharing.
 */
class SingleEventPage {

	/**
	 * Point "Back to Calendar" at the page the visitor came from, when that
	 * was a page on this site: the calendar page they clicked the event on,
	 * keeping its address. Not the dashboard, a search, or another event.
	 */
	private const BACK_LINK_SCRIPT = <<<'JS'
(function () {
	var link = document.querySelector('.webcal-single-event__back');
	if (!link || !document.referrer) return;
	var from;
	try { from = new URL(document.referrer); } catch (e) { return; }
	if (from.origin !== window.location.origin) return;
	if (/\/wp-admin\//.test(from.pathname) || /\/webcalendar\/event\//.test(from.pathname)
		|| from.searchParams.has('s') || from.searchParams.has('webcal_event_id')) return;
	link.href = from.href;
})();
JS;

	const QUERY_VAR = 'webcal_event_id';

	/**
	 * Virtual meeting keywords (case-insensitive match against full location string).
	 *
	 * @var string[]
	 */
	private const VIRTUAL_KEYWORDS = [
		'google meet',
		'zoom',
		'microsoft teams',
		'teams meeting',
		'webex',
		'skype',
		'gotomeeting',
		'goto meeting',
		'bluejeans',
		'jitsi',
		'whereby',
		'virtual',
		'online',
		'remote',
	];

	/**
	 * Classify a location string as 'physical', 'url', or 'virtual'.
	 *
	 * - 'url': starts with http:// or https://
	 * - 'virtual': matches a known virtual meeting keyword
	 * - 'physical': everything else (suitable for map rendering)
	 *
	 * @param string $location The event location string.
	 * @return string One of 'physical', 'url', or 'virtual'.
	 */
	public static function classify_location( string $location ): string {
		if ( '' === $location ) {
			return 'physical';
		}

		if ( preg_match( '#^https?://#i', $location ) ) {
			return 'url';
		}

		$lower = strtolower( $location );
		foreach ( self::VIRTUAL_KEYWORDS as $keyword ) {
			if ( str_contains( $lower, $keyword ) ) {
				return 'virtual';
			}
		}

		return 'physical';
	}

	/**
	 * The event name as safe HTML text, for every place WordPress prints a
	 * title without escaping it.
	 *
	 * Names typed in the editor were sanitize_text_field'd on the way in, but
	 * iCal imports and remote feeds store SUMMARY verbatim. The
	 * pre_get_document_title short-circuit and a post's post_title both reach
	 * the page unescaped (themes print the_title() as HTML), so an imported
	 * '</title><script>' would otherwise run for every visitor.
	 *
	 * @param Event $event The event entity.
	 */
	public static function html_title( Event $event ): string {
		return esc_html( wp_strip_all_tags( $event->name() ) );
	}

	/**
	 * Get the current setting value.
	 *
	 * @return string 'off', 'public', or 'all'.
	 */
	public static function get_mode(): string {
		$raw   = get_option( 'webcal_single_event_pages', 'off' );
		$value = is_scalar( $raw ) ? (string) $raw : 'off';
		return in_array( $value, [ 'off', 'public', 'all' ], true ) ? $value : 'off';
	}

	/**
	 * Hook into WordPress.
	 */
	public function init(): void {
		if ( self::get_mode() === 'off' ) {
			return;
		}
		add_action( 'init', [ $this, 'add_rewrite_rules' ] );
		add_filter( 'query_vars', [ $this, 'register_query_vars' ] );
		add_filter( 'the_posts', [ $this, 'inject_virtual_post' ], 10, 2 );
		add_action( 'template_redirect', [ $this, 'handle_404' ] );
		add_action( 'wp_head', [ $this, 'output_meta_tags' ], 1 );
		add_filter( 'redirect_canonical', [ $this, 'suppress_canonical_redirect' ] );
		add_filter( 'edit_post_link', [ $this, 'suppress_edit_link' ] );
		add_filter( 'comments_open', [ $this, 'suppress_comments' ], 10, 2 );
		add_filter( 'body_class', [ $this, 'add_body_class' ] );
	}

	/**
	 * Register rewrite rules for /webcalendar/event/{id}/ and /webcalendar/event/{id}-{slug}/.
	 */
	public function add_rewrite_rules(): void {
		// Match /webcalendar/event/123/ or /webcalendar/event/123-some-slug/
		add_rewrite_rule(
			'^webcalendar/event/([0-9]+)(?:-[^/]*)?/?$',
			'index.php?' . self::QUERY_VAR . '=$matches[1]',
			'top'
		);
	}

	/**
	 * Register the custom query variable.
	 *
	 * @param array<string> $vars Existing query vars.
	 * @return array<string>
	 */
	public function register_query_vars( array $vars ): array {
		$vars[] = self::QUERY_VAR;
		return $vars;
	}

	/**
	 * Inject a virtual WP_Post for event pages.
	 *
	 * Fires on the_posts filter. When the webcal_event_id query var is present,
	 * replaces the empty results with a virtual post so WordPress renders the
	 * event through the theme's page template.
	 *
	 * @param array<\WP_Post> $posts Posts from the main query.
	 * @param \WP_Query       $query The query object.
	 * @return array<\WP_Post>
	 */
	public function inject_virtual_post( array $posts, \WP_Query $query ): array {
		if ( is_admin() || ! $query->is_main_query() ) {
			return $posts;
		}

		$event_id_raw = $query->get( self::QUERY_VAR );
		if ( $event_id_raw === '' || $event_id_raw === 0 || $event_id_raw === '0' ) {
			return $posts;
		}

		$event_id = is_numeric( $event_id_raw ) ? (int) $event_id_raw : 0;
		$event    = $this->get_event( $event_id );
		if ( ! $event ) {
			return $posts;
		}

		if ( self::creator_opted_out( $event->createdBy() ) ) {
			return $posts;
		}

		// Pending submissions are Public by construction, so the access
		// checks below would publish them before a moderator has looked.
		if ( 'TENTATIVE' === $event->status() && ! EventVisibility::can_view( $event ) ) {
			return $posts;
		}

		// In 'public' mode, only public events get pages
		if ( self::get_mode() === 'public' && $event->access()->value !== 'P' ) {
			return $posts;
		}

		// Non-public events require authentication and access rights
		if ( $event->access()->value !== 'P' ) {
			if ( ! is_user_logged_in() ) {
				return $posts;
			}
			// Logged-in user must be owner or participant
			$current_login = wp_get_current_user()->user_login;
			if ( $event->createdBy() !== $current_login ) {
				$container    = Container::get_instance();
				$part_repo    = $container->get_participant_repository();
				$participants = $part_repo->get_participants( $event->id()->value() );
				if ( ! in_array( $current_login, $participants, true ) ) {
					return $posts;
				}
			}
		}

		// For recurring events, override the display date when ?date= is provided
		// so the single event page shows the occurrence the user clicked, not the
		// base event's original date.
		$occurrence_date = $this->resolve_occurrence_date( $event );
		if ( $occurrence_date !== null ) {
			$event = $this->with_occurrence_date( $event, $occurrence_date );
		}

		// Store event and occurrence date for meta tag output
		$GLOBALS['webcal_current_event']           = $event;
		$GLOBALS['webcal_current_occurrence_date'] = $occurrence_date;

		// "Back to Calendar" leads to the calendar page (CalendarPageLocator);
		// this sends a visitor who came from a page on the site back to that
		// page instead. Done in the browser, so the server's HTML is the same
		// for everyone and a page cache cannot hand one visitor's way back to
		// the next.
		wp_register_script( 'webcal-event-back', false, [], WEBCALENDAR_WP_VERSION, true );
		wp_enqueue_script( 'webcal-event-back' );
		wp_add_inline_script( 'webcal-event-back', self::BACK_LINK_SCRIPT );

		// Enqueue Leaflet for OpenStreetMap embed when event has a physical location
		$location_type = self::classify_location( $event->location() );
		// A venue that carries coordinates is mappable on its own. Requiring
		// free text as well meant an event with a proper venue and no
		// location string — which is what the TEC import produces when the
		// venue has no address lines — showed no map at all.
		$mappable     = ( $event->location() !== '' && 'physical' === $location_type )
			|| null !== self::venue_for( $event )?->latitude();
		$map_prov_raw = get_option( 'webcal_map_provider', 'osm' );
		$map_prov     = is_scalar( $map_prov_raw ) ? (string) $map_prov_raw : 'osm';
		// Map Provider "None": the location stays as text, with no map.
		if ( $mappable && 'none' !== $map_prov ) {

			if ( $map_prov === 'osm' ) {
				$plugin_url = plugin_dir_url( __DIR__ );
				wp_enqueue_style( 'webcal-leaflet', $plugin_url . 'vendor-assets/leaflet/leaflet.css', [], '1.9.4' );
				wp_enqueue_script( 'webcal-leaflet', $plugin_url . 'vendor-assets/leaflet/leaflet.js', [], '1.9.4', true );

				// Prefer the venue's stored coordinates. The Events Calendar
				// import brings them along and nothing has ever read them, so
				// every map view geocoded a text address through Nominatim —
				// a third-party round trip, rate-limited, and wrong whenever
				// the free-text location is ambiguous. With a pin we skip it.
				$venue_for_map = self::venue_for( $event );
				$fixed_lat     = $venue_for_map?->latitude();
				$fixed_lon     = $venue_for_map?->longitude();

				$loc_json_raw     = wp_json_encode( $event->location() );
				$loc_json         = $loc_json_raw === false ? '""' : $loc_json_raw;
				$fallback_msg_raw = wp_json_encode(
					'<p style="text-align:center;color:#646970;padding:20px">'
					. esc_html__( 'Map not available for this location.', 'agenticdaisy-calendar' )
					. '</p>'
				);
				$fallback_msg     = $fallback_msg_raw === false ? '""' : $fallback_msg_raw;

				$draw = "function draw(lat, lon) {\n"
				. "var m = L.map(el).setView([lat, lon], 15);\n"
				. "L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {\n"
				. "attribution: '© <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap</a> contributors'\n"
				. "}).addTo(m);\n"
				. "L.marker([lat, lon]).addTo(m);\n"
				. "}\n";

				if ( null !== $fixed_lat && null !== $fixed_lon ) {
					// Encode rather than concatenate: a float dropped into a
					// string is formatted by PHP's number-to-string rules,
					// which can yield scientific notation and is not
					// guaranteed to be valid JS. Everything else in this
					// snippet is JSON-encoded for the same reason.
					$coords_raw = wp_json_encode( [ $fixed_lat, $fixed_lon ] );
					$coords     = false === $coords_raw ? '[0,0]' : $coords_raw;
					$plot       = "draw.apply(null, {$coords});\n";
				} else {
					$plot = "fetch('https://nominatim.openstreetmap.org/search?q=' + encodeURIComponent(loc) + '&format=json&limit=1')\n"
					. ".then(function(r) { return r.json(); })\n"
					. ".then(function(d) {\n"
					. "if (!d || !d.length) { el.innerHTML = fb; return; }\n"
					. "draw(parseFloat(d[0].lat), parseFloat(d[0].lon));\n"
					. "})\n"
					. ".catch(function() { el.innerHTML = fb; });\n";
				}

				$map_init = "(function() {\n"
				. "var el = document.getElementById('webcal-osm-map');\n"
				. "if (!el) return;\n"
				. "var loc = {$loc_json};\n"
				. "var fb = {$fallback_msg};\n"
				. $draw
				. $plot
				. '})();';

				// The handle here was 'leaflet', which is not the handle the
				// script is registered under. wp_add_inline_script() returns
				// false for an unknown handle without saying anything, so the
				// initializer was never printed and the OpenStreetMap embed
				// has been an empty gray box the whole time.
				wp_add_inline_script( 'webcal-leaflet', $map_init );
			}
		}

		// Build and inject the virtual post
		$virtual_post = $this->build_virtual_post( $event );

		// Override WP_Query flags to simulate a singular page
		$query->is_page           = true;
		$query->is_singular       = true;
		$query->is_single         = false;
		$query->is_attachment     = false;
		$query->is_archive        = false;
		$query->is_category       = false;
		$query->is_tag            = false;
		$query->is_tax            = false;
		$query->is_author         = false;
		$query->is_date           = false;
		$query->is_year           = false;
		$query->is_month          = false;
		$query->is_day            = false;
		$query->is_time           = false;
		$query->is_search         = false;
		$query->is_feed           = false;
		$query->is_comment_feed   = false;
		$query->is_trackback      = false;
		$query->is_home           = false;
		$query->is_404            = false;
		$query->is_embed          = false;
		$query->is_paged          = false;
		$query->found_posts       = 1;
		$query->max_num_pages     = 1;
		$query->post_count        = 1;
		$query->queried_object    = $virtual_post;
		$query->queried_object_id = $virtual_post->ID;

		add_filter(
			'document_title_parts',
			function ( array $parts ) use ( $event ): array {
				$parts['title'] = $event->name();
				return $parts;
			}
		);
		add_filter(
			'pre_get_document_title',
			function () use ( $event ): string {
				return self::html_title( $event ) . ' - ' . get_bloginfo( 'name' );
			}
		);

		return [ $virtual_post ];
	}

	/**
	 * Build a virtual WP_Post object for an event.
	 *
	 * @param Event $event The event entity.
	 * @return \WP_Post
	 */
	private function build_virtual_post( Event $event ): \WP_Post {
		$container    = Container::get_instance();
		$part_repo    = $container->get_participant_repository();
		$participants = $part_repo->get_participants( $event->id()->value() );

		$post_content = $this->build_post_content( $event, $participants );

		return new \WP_Post(
			(object) [
				'ID'                    => 0,
				'post_author'           => '0',
				'post_date'             => $event->start()->format( 'Y-m-d H:i:s' ),
				'post_date_gmt'         => gmdate( 'Y-m-d H:i:s', $event->start()->getTimestamp() ),
				'post_content'          => $post_content,
				'post_title'            => self::html_title( $event ),
				'post_excerpt'          => wp_trim_words( wp_strip_all_tags( $event->description() ), 30, '...' ),
				'post_status'           => 'publish',
				'comment_status'        => 'closed',
				'ping_status'           => 'closed',
				'post_password'         => '',
				'post_name'             => sanitize_title( $event->name() ),
				'to_ping'               => '',
				'pinged'                => '',
				'post_modified'         => current_time( 'mysql' ),
				'post_modified_gmt'     => current_time( 'mysql', true ),
				'post_content_filtered' => '',
				'post_parent'           => 0,
				'guid'                  => self::get_event_url( $event ),
				'menu_order'            => 0,
				'post_type'             => 'page',
				'post_mime_type'        => '',
				'comment_count'         => '0',
				'filter'                => 'raw',
			]
		);
	}

	/**
	 * Build the event detail HTML for post_content.
	 *
	 * The page title is rendered by the theme template from post_title,
	 * so this method does not output an <h1>.
	 *
	 * @param Event          $event        The event entity.
	 * @param array<string>  $participants Participant logins.
	 * @return string
	 */
	private function build_post_content( Event $event, array $participants = [] ): string {
		// Build "Add to Calendar" URLs
		$start_utc = $event->start()->format( 'Ymd\THis\Z' );
		$end_utc   = $event->end()->format( 'Ymd\THis\Z' );
		$title_enc = rawurlencode( $event->name() );
		$desc_enc  = rawurlencode( wp_strip_all_tags( $event->description() ) );
		$loc_enc   = rawurlencode( $event->location() );

		$google_url = 'https://www.google.com/calendar/render?action=TEMPLATE'
		. '&text=' . $title_enc
		. '&dates=' . $start_utc . '/' . $end_utc
		. '&details=' . $desc_enc
		. '&location=' . $loc_enc;

		$outlook_url = 'https://outlook.live.com/calendar/0/action/compose'
		. '?subject=' . $title_enc
		. '&startdt=' . rawurlencode( $event->start()->format( 'c' ) )
		. '&enddt=' . rawurlencode( $event->end()->format( 'c' ) )
		. '&body=' . $desc_enc
		. '&location=' . $loc_enc;

		$dur_secs = $event->end()->getTimestamp() - $event->start()->getTimestamp();
		$dur_h    = str_pad( (string) intdiv( max( 0, $dur_secs ), 3600 ), 2, '0', STR_PAD_LEFT );
		$dur_m    = str_pad( (string) intdiv( max( 0, $dur_secs ) % 3600, 60 ), 2, '0', STR_PAD_LEFT );

		$yahoo_url = 'https://calendar.yahoo.com/?v=60'
		. '&title=' . $title_enc
		. '&st=' . $start_utc
		. '&dur=' . $dur_h . $dur_m
		. '&desc=' . $desc_enc
		. '&in_loc=' . $loc_enc;

		$ics_url = rest_url( 'webcal/v1/events/' . $event->id()->value() . '/export' );

		// Build share URLs
		$event_url   = self::get_event_url( $event );
		$share_title = rawurlencode( $event->name() );
		$share_url   = rawurlencode( $event_url );
		$share_desc  = rawurlencode( wp_trim_words( wp_strip_all_tags( $event->description() ), 20, '...' ) );

		$facebook_url = 'https://www.facebook.com/sharer/sharer.php?u=' . $share_url;
		$x_url        = 'https://x.com/intent/tweet?text=' . $share_title . '&url=' . $share_url;
		$linkedin_url = 'https://www.linkedin.com/sharing/share-offsite/?url=' . $share_url;
		$email_url    = 'mailto:?subject=' . $share_title . '&body=' . $share_desc . '%0A%0A' . $share_url;

		$map_provider_raw = get_option( 'webcal_map_provider', 'osm' );
		$map_provider     = is_scalar( $map_provider_raw ) ? (string) $map_provider_raw : 'osm';
		$maps_api_key     = get_option( 'webcal_google_maps_api_key', '' );

		$fi_raw            = get_option( 'webcal_featured_image_' . $event->id()->value(), 0 );
		$featured_image_id = is_numeric( $fi_raw ) ? (int) $fi_raw : 0;

		// Venue and organizer. Both were imported and stored from the day the
		// TEC migration landed and shown nowhere, which is why the importer
		// grew a checkbox to paste the organizer's details into the
		// description instead — the only way they ever reached a reader.
		$venue     = self::venue_for( $event );
		$organizer = self::organizer_for( $event );
		$extras    = self::extras_for( $event );
		$edit_url  = self::edit_url( $event );
		// Holidays are an overlay, not something to copy.
		$duplicate_url = '__holidays__' === $event->createdBy() ? '' : self::duplicate_url( $event );

		wp_enqueue_style(
			'webcal-single-event',
			WEBCALENDAR_WP_URL . 'includes/css/single-event.css',
			[],
			WEBCALENDAR_WP_VERSION
		);

		ob_start();
		?>
<div class="webcal-single-event">
		<?php
		// One line of markup: this is post content, and wpautop() wraps each
		// link that sits on a line of its own in a paragraph, which put Edit
		// and Duplicate on separate indented lines under Back to Calendar.
		$nav = '<a class="webcal-single-event__back" href="' . esc_url( ( new CalendarPageLocator() )->url() ) . '">&larr; ' . esc_html__( 'Back to Calendar', 'agenticdaisy-calendar' ) . '</a>';
		if ( '' !== $edit_url ) {
			$nav .= '<a class="webcal-single-event__edit" href="' . esc_url( $edit_url ) . '">' . esc_html__( 'Edit', 'agenticdaisy-calendar' ) . '</a>';
		}
		if ( '' !== $duplicate_url ) {
			$nav .= '<a class="webcal-single-event__duplicate" href="' . esc_url( $duplicate_url ) . '">' . esc_html__( 'Duplicate', 'agenticdaisy-calendar' ) . '</a>';
		}
		?>
	<div class="webcal-single-event__nav"><?php echo $nav; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- every part escaped above ?></div>
		<?php if ( $featured_image_id > 0 ) : ?>
			<?php
			// One line, as with $nav above: wpautop would otherwise add a
			// paragraph inside the link. It links to the full-size file, when
			// the file is there to link to.
			$hero      = wp_get_attachment_image(
				$featured_image_id,
				'large',
				false,
				[
					'class'   => 'webcal-single-event__featured-img',
					'loading' => 'eager',
				]
			);
			$hero_full = (string) wp_get_attachment_url( $featured_image_id );
			if ( '' !== $hero_full ) {
				$hero = '<a href="' . esc_url( $hero_full ) . '">' . $hero . '</a>';
			}
			?>
	<div class="webcal-single-event__featured-image" style="margin-bottom:20px"><?php echo $hero; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- wp_get_attachment_image() returns escaped HTML; the URL is escaped above ?></div>
	<?php endif; ?>
	<div class="webcal-single-event__meta">
		<?php
		$date_fmt = webcal_date_format();
		$time_fmt = webcal_time_php_format();
		// An event that ends on a later day says which day.
		$end_fmt = $event->start()->format( 'Ymd' ) === $event->end()->format( 'Ymd' )
			? $time_fmt
			: $date_fmt . ' ' . $time_fmt;
		?>
	<div class="webcal-single-event__date">
		<?php if ( $event->isAllDay() ) : ?>
			<?php echo esc_html( self::format_local( $event->start(), $date_fmt ) ); ?>
		&mdash; <?php esc_html_e( 'All day', 'agenticdaisy-calendar' ); ?>
		<?php else : ?>
			<?php echo esc_html( self::format_local( $event->start(), $date_fmt ) ); ?>
		&mdash;
			<?php echo esc_html( self::format_local( $event->start(), $time_fmt ) ); ?>
		&ndash;
			<?php echo esc_html( self::format_local( $event->end(), $end_fmt ) ); ?>
		<?php endif; ?>
	</div>

		<?php
		$loc_type = self::classify_location( $event->location() );
		?>
		<?php if ( $event->location() !== '' ) : ?>
		<div class="webcal-single-event__location" style="margin-top:4px">
			<?php if ( 'url' === $loc_type ) : ?>
				<a href="<?php echo esc_url( $event->location() ); ?>" target="_blank" rel="noopener noreferrer">
					<?php echo esc_html( $event->location() ); ?> &#x2197;
				</a>
			<?php else : ?>
				<?php echo esc_html( $event->location() ); ?>
			<?php endif; ?>
		</div>
	<?php endif; ?>

		<?php
		// Virtual / hybrid events. Shown alongside the physical location
		// rather than instead of it — an event with both is hybrid, and
		// attendees need to see both ways in.
		$conference_url = $event->conferenceUrl();
		?>
		<?php if ( is_string( $conference_url ) && '' !== $conference_url ) : ?>
		<div class="webcal-single-event__conference" style="margin-top:4px">
			<a href="<?php echo esc_url( $conference_url ); ?>" target="_blank" rel="noopener noreferrer">
				<?php
				$conference_label = $event->conferenceLabel();
				echo esc_html(
					is_string( $conference_label ) && '' !== $conference_label
						/* translators: %s: meeting provider name, e.g. Zoom. */
						? sprintf( __( 'Join online (%s)', 'agenticdaisy-calendar' ), $conference_label )
						: __( 'Join online', 'agenticdaisy-calendar' )
				);
				?>
				&#x2197;
			</a>
		</div>
	<?php endif; ?>

		<?php
		// Every category the event is in, primary first: an event can sit
		// on several category calendars at once.
		$event_categories = ( new \WebCalendar\WP\REST\EventTransformer() )->get_categories_for_event( $event );
		?>
		<?php if ( [] !== $event_categories ) : ?>
		<div class="webcal-single-event__categories" style="margin-top:4px">
			<?php foreach ( $event_categories as $i => $event_category ) : ?>
				<?php echo 0 === $i ? '' : ', '; ?>
			<span class="webcal-single-event__category">
				<?php if ( null !== $event_category['color'] && '' !== $event_category['color'] ) : ?>
				<span aria-hidden="true" style="display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px;background:<?php echo esc_attr( $event_category['color'] ); ?>"></span>
				<?php endif; ?>
				<?php echo esc_html( $event_category['name'] ); ?>
			</span>
			<?php endforeach; ?>
		</div>
		<?php endif; ?>
	</div>

		<?php if ( null !== $venue ) : ?>
	<div class="webcal-single-event__venue" style="margin-top:12px">
		<strong><?php echo esc_html( $venue->name() ); ?></strong>
			<?php if ( null !== $venue->url() ) : ?>
		<a href="<?php echo esc_url( $venue->url() ); ?>" target="_blank" rel="noopener noreferrer">&#x2197;</a>
			<?php endif; ?>
			<?php if ( null !== $venue->phone() ) : ?>
		<div><?php echo esc_html( $venue->phone() ); ?></div>
			<?php endif; ?>
	</div>
	<?php endif; ?>

		<?php if ( array() !== $extras ) : ?>
	<dl class="webcal-single-event__extras" style="margin-top:12px">
			<?php foreach ( $extras as $extra ) : ?>
		<dt style="font-weight:600"><?php echo esc_html( $extra['label'] ); ?></dt>
		<dd style="margin:0 0 6px">
				<?php if ( 'url' === $extra['type'] ) : ?>
			<a href="<?php echo esc_url( $extra['value'] ); ?>" target="_blank" rel="noopener noreferrer">
					<?php echo esc_html( $extra['value'] ); ?> &#x2197;
			</a>
				<?php elseif ( 'checkbox' === $extra['type'] ) : ?>
					<?php esc_html_e( 'Yes', 'agenticdaisy-calendar' ); ?>
				<?php elseif ( 'email' === $extra['type'] ) : ?>
					<?php $safe_extra_email = antispambot( $extra['value'] ); ?>
			<a href="mailto:<?php echo esc_attr( $safe_extra_email ); ?>"><?php echo esc_html( $safe_extra_email ); ?></a>
				<?php else : ?>
					<?php echo esc_html( $extra['value'] ); ?>
				<?php endif; ?>
		</dd>
			<?php endforeach; ?>
	</dl>
	<?php endif; ?>

		<?php if ( null !== $organizer ) : ?>
	<div class="webcal-single-event__organizer" style="margin-top:12px">
		<div>
			<?php
			/* translators: %s: organizer name. */
			echo esc_html( sprintf( __( 'Organized by %s', 'agenticdaisy-calendar' ), $organizer->name() ) );
			?>
		</div>
			<?php if ( null !== $organizer->phone() ) : ?>
		<div><?php echo esc_html( $organizer->phone() ); ?></div>
			<?php endif; ?>
			<?php if ( null !== $organizer->email() ) : ?>
				<?php
				// antispambot() entity-encodes the address so it still works for a
				// reader and reads as gibberish to a naive harvester. The address is
				// published either way — the site owner typed it in to be published
				// — this only declines to serve it as plain text.
				$safe_email = antispambot( $organizer->email() );
				?>
		<div><a href="mailto:<?php echo esc_attr( $safe_email ); ?>"><?php echo esc_html( $safe_email ); ?></a></div>
			<?php endif; ?>
			<?php if ( null !== $organizer->url() ) : ?>
		<div>
			<a href="<?php echo esc_url( $organizer->url() ); ?>" target="_blank" rel="noopener noreferrer">
				<?php echo esc_html( $organizer->url() ); ?> &#x2197;
			</a>
		</div>
			<?php endif; ?>
	</div>
	<?php endif; ?>

		<?php
		// Mirrors the enqueue-side condition: a venue with coordinates is
		// mappable whether or not the event carries a location string.
		$show_map = 'none' !== $map_provider
			&& ( ( $event->location() !== '' && 'physical' === $loc_type )
				|| ( null !== $venue && null !== $venue->latitude() ) );
		?>
		<?php if ( $show_map ) : ?>
			<?php if ( $map_provider === 'google' && is_scalar( $maps_api_key ) && (string) $maps_api_key !== '' ) : ?>
		<div class="webcal-single-event__map" style="margin-bottom:24px">
		<iframe
			width="100%"
			height="300"
			style="border:0;border-radius:6px"
			loading="lazy"
			referrerpolicy="no-referrer-when-downgrade"
			src="<?php echo esc_url( 'https://www.google.com/maps/embed/v1/place?key=' . (string) $maps_api_key . '&q=' . rawurlencode( $event->location() ) ); ?>"
			title="<?php esc_attr_e( 'Event location map', 'agenticdaisy-calendar' ); ?>"
		></iframe>
		</div>
	<?php else : ?>
		<div class="webcal-single-event__map" style="margin-bottom:24px">
		<div id="webcal-osm-map" style="height:300px;border-radius:6px;position:relative;z-index:0;background:#f0f0f1"></div>
		<div style="margin-top:4px">
			<a href="<?php echo esc_url( 'https://www.openstreetmap.org/search?query=' . rawurlencode( $event->location() ) ); ?>" target="_blank" rel="noopener noreferrer" style="font-size:13px">
			<?php esc_html_e( 'View larger map on OpenStreetMap', 'agenticdaisy-calendar' ); ?> &#x2197;
			</a>
		</div>
		</div>
	<?php endif; ?>
	<?php endif; ?>

		<?php if ( $event->description() !== '' ) : ?>
	<div class="webcal-single-event__description">
			<?php
			$desc = \WebCalendar\WP\REST\EventTransformer::render_description( $event );
			if ( $desc !== wp_strip_all_tags( $desc ) ) {
				echo wp_kses_post( $desc );
			} else {
				echo wp_kses_post( nl2br( $desc ) );
			}
			?>
	</div>
	<?php endif; ?>

		<?php
		// Files attached to the event. The list view and Upcoming Events
		// always showed them; this page did not (wordpress.org support). One
		// whose Media Library file is gone has no URL and is left out.
		$attachments = [];
		$stored      = get_option( 'webcal_attachments_' . $event->id()->value(), [] );
		foreach ( \WebCalendar\WP\REST\EventTransformer::resolve_attachments( $stored ) as $attachment ) {
			if ( ! isset( $attachment['url'] ) || '' === $attachment['url'] ) {
				continue;
			}
			$attachments[] = [
				'url'  => $attachment['url'],
				'name' => isset( $attachment['filename'] ) && '' !== $attachment['filename']
					? $attachment['filename']
					: basename( (string) wp_parse_url( $attachment['url'], PHP_URL_PATH ) ),
			];
		}
		?>
		<?php if ( [] !== $attachments ) : ?>
	<div class="webcal-single-event__attachments">
		<h3><?php esc_html_e( 'Attachments', 'agenticdaisy-calendar' ); ?></h3>
		<ul>
			<?php foreach ( $attachments as $attachment ) : ?>
				<?php
				$file_url  = $attachment['url'];
				$file_name = $attachment['name'];
				?>
			<li>
				<?php if ( 1 === preg_match( '/\.(jpe?g|png|gif|webp)$/i', $file_name ) ) : ?>
				<a href="<?php echo esc_url( $file_url ); ?>" target="_blank" rel="noopener noreferrer"><img src="<?php echo esc_url( $file_url ); ?>" alt="<?php echo esc_attr( $file_name ); ?>" class="webcal-single-event__attachment-thumb" style="max-width:160px;max-height:120px;display:block;margin-bottom:4px;border-radius:4px" loading="lazy" /></a>
				<?php endif; ?>
				<a href="<?php echo esc_url( $file_url ); ?>" target="_blank" rel="noopener noreferrer"><?php echo esc_html( $file_name ); ?></a>
			</li>
			<?php endforeach; ?>
		</ul>
	</div>
		<?php endif; ?>

		<?php if ( ! empty( $participants ) ) : ?>
	<div class="webcal-single-event__participants">
		<h3><?php esc_html_e( 'Participants', 'agenticdaisy-calendar' ); ?></h3>
		<ul>
			<?php foreach ( $participants as $login ) : ?>
			<li>
			<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
				<?php echo esc_html( $login ); ?>
			</li>
		<?php endforeach; ?>
		</ul>
	</div>
	<?php endif; ?>

	<div class="webcal-single-event__actions">
	<a href="<?php echo esc_url( $google_url ); ?>" target="_blank" rel="noopener noreferrer" title="<?php esc_attr_e( 'Add to Google Calendar', 'agenticdaisy-calendar' ); ?>">
		<svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
		Google
	</a>
	<a href="<?php echo esc_url( $outlook_url ); ?>" target="_blank" rel="noopener noreferrer" title="<?php esc_attr_e( 'Add to Outlook', 'agenticdaisy-calendar' ); ?>">
		<svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
		Outlook
	</a>
	<a href="<?php echo esc_url( $yahoo_url ); ?>" target="_blank" rel="noopener noreferrer" title="<?php esc_attr_e( 'Add to Yahoo Calendar', 'agenticdaisy-calendar' ); ?>">
		<svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
		Yahoo
	</a>
	<a href="<?php echo esc_url( $ics_url ); ?>" title="<?php esc_attr_e( 'Download .ics file', 'agenticdaisy-calendar' ); ?>">
		<svg width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0l-4-4m4 4l4-4"/><path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"/></svg>
		.ics
	</a>
	</div>

	<div class="webcal-single-event__share">
	<span style="font-size:11px;color:#787c82;text-transform:uppercase;letter-spacing:0.5px"><?php esc_html_e( 'Share', 'agenticdaisy-calendar' ); ?></span>
	<a href="<?php echo esc_url( $facebook_url ); ?>" target="_blank" rel="noopener noreferrer" aria-label="<?php esc_attr_e( 'Share on Facebook', 'agenticdaisy-calendar' ); ?>" title="Facebook">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
	</a>
	<a href="<?php echo esc_url( $x_url ); ?>" target="_blank" rel="noopener noreferrer" aria-label="<?php esc_attr_e( 'Share on X', 'agenticdaisy-calendar' ); ?>" title="X">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
	</a>
	<a href="<?php echo esc_url( $linkedin_url ); ?>" target="_blank" rel="noopener noreferrer" aria-label="<?php esc_attr_e( 'Share on LinkedIn', 'agenticdaisy-calendar' ); ?>" title="LinkedIn">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>
	</a>
	<a href="<?php echo esc_url( $email_url ); ?>" aria-label="<?php esc_attr_e( 'Share via Email', 'agenticdaisy-calendar' ); ?>" title="<?php esc_attr_e( 'Email', 'agenticdaisy-calendar' ); ?>">
		<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>
	</a>
	</div>
</div>
		<?php
		return (string) ob_get_clean();
	}

	/**
	 * Output JSON-LD and Open Graph meta tags in wp_head.
	 */
	public function output_meta_tags(): void {
		if ( empty( $GLOBALS['webcal_current_event'] ) ) {
			return;
		}

		/** @var Event $event */
		$event = $GLOBALS['webcal_current_event'];

		/** @var \DateTimeImmutable|null $occ_date */
		$occ_date = $GLOBALS['webcal_current_occurrence_date'] ?? null;
		$url      = self::get_event_url( $event, $occ_date );

		$this->output_json_ld( $event, $url );
		$this->output_open_graph( $event, $url );
		$this->output_canonical( $url );
		$this->output_meta_description( $event );
	}

	/**
	 * Output Schema.org Event JSON-LD.
	 *
	 * @param Event $event The event entity.
	 */
	private function output_json_ld( Event $event, string $url ): void {
		$schema = [
			'@context'  => 'https://schema.org',
			'@type'     => 'Event',
			'name'      => $event->name(),
			'url'       => $url,
			'startDate' => $event->start()->format( 'c' ),
			'endDate'   => $event->end()->format( 'c' ),
		];

		if ( $event->description() !== '' ) {
			$schema['description'] = wp_strip_all_tags( $event->description() );
		}

		$loc_type = self::classify_location( $event->location() );

		if ( $event->location() !== '' ) {
			if ( 'url' === $loc_type ) {
				$schema['location'] = [
					'@type' => 'VirtualLocation',
					'url'   => $event->location(),
				];
			} elseif ( 'virtual' === $loc_type ) {
				$schema['location'] = [
					'@type' => 'VirtualLocation',
					'name'  => $event->location(),
				];
			} else {
				$schema['location'] = [
					'@type'   => 'Place',
					'name'    => $event->location(),
					'address' => $event->location(),
				];
			}
		}

		$image_url = self::get_event_image_url( $event );
		if ( $image_url === '' ) {
			$image_url = self::get_fallback_image_url();
		}
		if ( $image_url !== '' ) {
			$schema['image'] = $image_url;
		}

		$schema['eventStatus'] = 'https://schema.org/EventScheduled';

		if ( 'physical' === $loc_type || '' === $event->location() ) {
			$schema['eventAttendanceMode'] = 'https://schema.org/OfflineEventAttendanceMode';
		} else {
			$schema['eventAttendanceMode'] = 'https://schema.org/OnlineEventAttendanceMode';
		}

		// The event's own organizer when it has one. This said "the site" for
		// every event regardless, which is wrong in the ordinary case where a
		// calendar carries other people's events — and search engines read it.
		$schema_organizer = self::organizer_for( $event );
		if ( null !== $schema_organizer ) {
			// No email here on purpose. The visible link runs through
			// antispambot(), and repeating the address in plain text inside
			// JSON-LD a few elements further up the same page would hand it
			// straight back to anything scraping for addresses.
			$schema['organizer'] = array_filter(
				[
					'@type'     => 'Organization',
					'name'      => $schema_organizer->name(),
					'url'       => $schema_organizer->url(),
					'telephone' => $schema_organizer->phone(),
				],
				static fn( $value ): bool => null !== $value
			);
		} else {
			$schema['organizer'] = [
				'@type' => 'Organization',
				'name'  => get_bloginfo( 'name' ),
				'url'   => home_url(),
			];
		}

		$schema_venue = self::venue_for( $event );
		if ( null !== $schema_venue ) {
			$place   = [
				'@type' => 'Place',
				'name'  => $schema_venue->name(),
			];
			$address = array_filter(
				[
					'@type'           => 'PostalAddress',
					'streetAddress'   => $schema_venue->address(),
					'addressLocality' => $schema_venue->city(),
					'addressRegion'   => $schema_venue->state(),
					'postalCode'      => $schema_venue->zip(),
					'addressCountry'  => $schema_venue->country(),
				],
				static fn( $value ): bool => null !== $value
			);
				if ( count( $address ) > 1 ) {
					$place['address'] = $address;
				}
				if ( null !== $schema_venue->latitude() && null !== $schema_venue->longitude() ) {
					$place['geo'] = [
						'@type'     => 'GeoCoordinates',
						'latitude'  => $schema_venue->latitude(),
						'longitude' => $schema_venue->longitude(),
					];
				}
				$schema['location'] = $place;
		}

		$json = wp_json_encode( $schema );
		if ( false !== $json ) {
			echo '<script type="application/ld+json">' . $json . '</script>' . "\n"; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- wp_json_encode() is the recommended WP function for safe JSON output
		}
	}

	/**
	 * Output Open Graph and Twitter Card meta tags.
	 *
	 * @param Event $event The event entity.
	 */
	private function output_open_graph( Event $event, string $url ): void {
		$title       = $event->name();
		$description = wp_trim_words( wp_strip_all_tags( $event->description() ), 30, '...' );
		$site_name   = (string) get_bloginfo( 'name' );
		$date_str    = self::format_local( $event->start(), webcal_date_format() . ' ' . webcal_time_php_format() );

		if ( $description === '' ) {
			$description = sprintf(
			/* translators: 1: event date */
				__( 'Event on %s', 'agenticdaisy-calendar' ),
				$date_str
			);
		}

		echo '<meta property="og:type" content="article" />' . "\n";
		echo '<meta property="og:title" content="' . esc_attr( $title ) . '" />' . "\n";
		echo '<meta property="og:description" content="' . esc_attr( $description ) . '" />' . "\n";
		echo '<meta property="og:url" content="' . esc_url( $url ) . '" />' . "\n";
		echo '<meta property="og:site_name" content="' . esc_attr( $site_name ) . '" />' . "\n";

		$event_image_url = self::get_event_image_url( $event );
		$image_url       = $event_image_url !== '' ? $event_image_url : self::get_fallback_image_url();
		if ( $image_url !== '' ) {
			echo '<meta property="og:image" content="' . esc_url( $image_url ) . '" />' . "\n";
			echo '<meta name="twitter:image" content="' . esc_url( $image_url ) . '" />' . "\n";
		}

		$twitter_card = $event_image_url !== '' ? 'summary_large_image' : 'summary';
		echo '<meta name="twitter:card" content="' . esc_attr( $twitter_card ) . '" />' . "\n";
		echo '<meta name="twitter:title" content="' . esc_attr( $title ) . '" />' . "\n";
		echo '<meta name="twitter:description" content="' . esc_attr( $description ) . '" />' . "\n";
	}

	/**
	 * An event time in the given PHP format, in the event's own zone, with
	 * month and day names in the site language.
	 *
	 * The page used to hard-code 'l, F j, Y' and 'g:i A', so it ignored the
	 * Date Format and Time Format settings and always printed English names.
	 *
	 * @param \DateTimeImmutable $when   The instant.
	 * @param string             $format PHP date format.
	 */
	private static function format_local( \DateTimeImmutable $when, string $format ): string {
		return (string) wp_date( $format, $when->getTimestamp(), $when->getTimezone() );
	}

	/**
	 * Output canonical URL tag, replacing WordPress's default.
	 *
	 * @param string $url The canonical URL.
	 */
	private function output_canonical( string $url ): void {
		remove_action( 'wp_head', 'rel_canonical' );
		echo '<link rel="canonical" href="' . esc_url( $url ) . '" />' . "\n";
	}

	/**
	 * Output meta description tag.
	 *
	 * @param Event $event The event entity.
	 */
	private function output_meta_description( Event $event ): void {
		$description = wp_trim_words( wp_strip_all_tags( $event->description() ), 30, '...' );
		$date_str    = self::format_local( $event->start(), webcal_date_format() . ' ' . webcal_time_php_format() );

		if ( $description === '' ) {
			$description = sprintf(
			/* translators: 1: event date */
				__( 'Event on %s', 'agenticdaisy-calendar' ),
				$date_str
			);
		}

		echo '<meta name="description" content="' . esc_attr( $description ) . '" />' . "\n";
	}

	/**
	 * Get the featured image URL for an event, or empty string if none.
	 *
	 * Resolution order:
	 *   1. A WP Media Library attachment the user picked in the admin UI
	 *      (stored in the `webcal_featured_image_{id}` option).
	 *   2. The RFC 7986 IMAGE property imported from a VEVENT (stored in
	 *      the domain entity's `image` field via core's EventMapper).
	 *      Only HTTPS URLs are accepted to avoid mixed-content warnings
	 *      and to block local-path injection.
	 *
	 * @param Event $event The event entity.
	 * @return string Image URL, or empty string.
	 */
	private static function get_event_image_url( Event $event ): string {
		$raw           = get_option( 'webcal_featured_image_' . $event->id()->value(), 0 );
		$attachment_id = is_numeric( $raw ) ? (int) $raw : 0;
		if ( $attachment_id > 0 ) {
			$url = wp_get_attachment_url( $attachment_id );
			if ( is_string( $url ) && $url !== '' ) {
				return $url;
			}
		}

		// RFC 7986 IMAGE property fallback for events imported from iCal.
		$ical_image = $event->image();
		if ( is_string( $ical_image ) && $ical_image !== '' ) {
			$validated = wp_http_validate_url( $ical_image );
			if ( is_string( $validated ) && str_starts_with( $validated, 'https://' ) ) {
				return esc_url_raw( $validated );
			}
		}

		return '';
	}

	/**
	 * Get a fallback image URL from the site's custom logo or site icon.
	 *
	 * @return string Image URL, or empty string if none configured.
	 */
	private static function get_fallback_image_url(): string {
		// Prefer custom logo (typically wider, better for social sharing)
		$logo_id_raw = get_theme_mod( 'custom_logo' );
		if ( is_numeric( $logo_id_raw ) ) {
			$logo_src = wp_get_attachment_image_src( (int) $logo_id_raw, 'full' );
			if ( is_array( $logo_src ) && ! empty( $logo_src[0] ) ) {
				return (string) $logo_src[0];
			}
		}

		// Fall back to site icon (512x512)
		$icon_url = get_site_icon_url( 512 );
		if ( $icon_url !== '' ) {
			return $icon_url;
		}

		return '';
	}

	/**
	 * Prevent WordPress from redirecting virtual event pages.
	 *
	 * @param string|false $redirect_url The canonical redirect URL.
	 * @return string|false
	 */
	public function suppress_canonical_redirect( $redirect_url ) {
		if ( get_query_var( self::QUERY_VAR, '' ) !== '' ) {
			return false;
		}
		return $redirect_url;
	}

	/**
	 * Hide the "Edit" link on virtual event pages.
	 *
	 * @param string $link The edit post link HTML.
	 * @return string
	 */
	public function suppress_edit_link( string $link ): string {
		if ( get_query_var( self::QUERY_VAR, '' ) !== '' ) {
			return '';
		}
		return $link;
	}

	/**
	 * Close comments on virtual event pages.
	 *
	 * @param bool $open    Whether comments are open.
	 * @param int  $post_id The post ID.
	 * @return bool
	 */
	public function suppress_comments( bool $open, int $post_id ): bool {
		if ( get_query_var( self::QUERY_VAR, '' ) !== '' ) {
			return false;
		}
		return $open;
	}

	/**
	 * Add a body class for event pages.
	 *
	 * @param array<string> $classes Existing body classes.
	 * @return array<string>
	 */
	public function add_body_class( array $classes ): array {
		if ( get_query_var( self::QUERY_VAR, '' ) !== '' ) {
			$classes[] = 'webcal-single-event-page';
		}
		return $classes;
	}

	/**
	 * Set proper 404 status when event URL is matched but event is not found.
	 *
	 * The inject_virtual_post filter returns the original empty posts array
	 * when the event doesn't exist, but WordPress doesn't know the URL was
	 * intended to be an event page. This hook explicitly sets 404 status.
	 */
	public function handle_404(): void {
		$event_id_raw = get_query_var( self::QUERY_VAR, '' );
		if ( $event_id_raw === '' || $event_id_raw === 0 || $event_id_raw === '0' ) {
			return;
		}

		// If the virtual post was injected, the global will be set
		if ( ! empty( $GLOBALS['webcal_current_event'] ) ) {
			return;
		}

		// Query var present but no event found -- this is a 404
		global $wp_query;
		$wp_query->set_404();
		status_header( 404 );
		nocache_headers();
	}

	/**
	 * Retrieve an event by ID.
	 *
	 * @param int $event_id Event ID.
	 * @return Event|null
	 */
	private function get_event( int $event_id ): ?Event {
		try {
			$repo = Container::get_instance()->get_event_repository();
			return $repo->findById( new EventId( $event_id ) );
		} catch ( \Exception $e ) {
			return null;
		}
	}

	/**
	 * Check if an event creator has opted out of single event pages.
	 *
	 * @param string $creator_login The event creator's login.
	 * @return bool True if the creator opted out.
	 */
	public static function creator_opted_out( string $creator_login ): bool {
		// System accounts (e.g. __holidays__) never opt out
		if ( str_starts_with( $creator_login, '__' ) ) {
			return false;
		}

		try {
			$user_repo = Container::get_instance()->get_user_repository();
			$prefs     = $user_repo->getPreferences( $creator_login );
			foreach ( $prefs as $pref ) {
				if ( $pref->key() === 'single_event_pages' && $pref->value() === 'off' ) {
					return true;
				}
			}
		// phpcs:ignore Generic.CodeAnalysis.EmptyStatement.DetectedCatch -- preference lookup failure should not block page rendering
		} catch ( \Throwable $e ) {
			// Preference unavailable; fall through to default behavior.
		}

		return false;
	}

	/**
	 * Resolve the occurrence date from the ?date= query parameter.
	 *
	 * Validates that the date is a real occurrence of the event's recurrence
	 * rule. Returns null for non-recurring events or if no valid date is given.
	 *
	 * @param Event $event The base event entity.
	 * @return \DateTimeImmutable|null The validated occurrence date, or null.
	 */
	private function resolve_occurrence_date( Event $event ): ?\DateTimeImmutable {
		if ( ! $event->recurrence()->isRepeating() ) {
			return null;
		}

	  // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Public read-only page, no state change.
		$date_raw = isset( $_GET['date'] ) && is_string( $_GET['date'] ) ? sanitize_text_field( wp_unslash( $_GET['date'] ) ) : '';
		if ( $date_raw === '' || ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $date_raw ) ) {
			return null;
		}

		try {
			$requested = new \DateTimeImmutable( $date_raw );
		} catch ( \Exception $e ) {
			return null;
		}

		// Expansion walks from DTSTART to the requested day, so a day before
		// the series or beyond the horizon is refused before any of it runs.
		$day_start = $requested->setTime( 0, 0, 0 );
		$day_end   = $requested->setTime( 23, 59, 59 );
		if ( $day_end < $event->start() || ! ExpansionWindow::allows( $day_start, $day_end ) ) {
			return null;
		}

		// Validate that the requested date is an actual occurrence by expanding
		// the recurrence around that date (single-day window).
		try {
			$recurrence_svc = Container::get_instance()->get_recurrence_service();
			$range          = new \WebCalendar\Core\Domain\ValueObject\DateRange( $day_start, $day_end );
			$occurrences    = $recurrence_svc->expand( $event, $range );
			if ( empty( $occurrences ) ) {
				return null;
			}
		} catch ( \Throwable $e ) {
			return null;
		}

		return $requested;
	}

	/**
	 * Create a copy of an event with its start date shifted to an occurrence date.
	 *
	 * Preserves the original time-of-day and duration; only the date portion changes.
	 *
	 * @param Event              $event          The base event entity.
	 * @param \DateTimeImmutable $occurrence_date The occurrence date.
	 * @return Event A new Event with the adjusted start date.
	 */
	private function with_occurrence_date( Event $event, \DateTimeImmutable $occurrence_date ): Event {
		$original_start = $event->start();
		$new_start      = $occurrence_date->setTime(
			(int) $original_start->format( 'H' ),
			(int) $original_start->format( 'i' ),
			(int) $original_start->format( 's' )
		);

		// Display-only entity, but it still has to look like the event it
		// stands for: rebuilding it field by field once lost an occurrence
		// page the image, venue, organizer and conference link that the
		// series' own page shows.
		return $event->with( start: $new_start );
	}

	/**
	 * Where "Edit" on the event's page leads: the admin calendar, told to open
	 * this event's form and to come back to this page afterward (see
	 * addEventLink.js). Empty for anyone who may not edit the event, so the
	 * link is not shown.
	 *
	 * @param Event $event The event, its start moved to the occurrence shown.
	 */
	public static function edit_url( Event $event ): string {
		if ( ! EventEditPermission::allows( $event ) ) {
			return '';
		}
		return self::admin_link( $event, 'webcal_edit' );
	}

	/**
	 * Where "Duplicate" on the event's page leads: the admin calendar's dialog
	 * that copies this event to other dates, coming back here afterward.
	 * Copying is a create, so it is offered to anyone who may create events
	 * (the duplicate endpoint also checks they may read this one); empty for
	 * everyone else.
	 *
	 * @param Event $event The event, its start moved to the occurrence shown.
	 */
	public static function duplicate_url( Event $event ): string {
		if ( ! is_user_logged_in() || ! current_user_can( 'webcal_can_edit' ) ) {
			return '';
		}
		return self::admin_link( $event, 'webcal_duplicate' );
	}

	/**
	 * A deep link into the admin calendar for this event (see addEventLink.js).
	 *
	 * @param Event  $event The event, its start moved to the occurrence shown.
	 * @param string $param webcal_edit or webcal_duplicate.
	 */
	private static function admin_link( Event $event, string $param ): string {
		$return_url = self::get_event_url( $event, $event->start() );

		$args = [
			'page' => 'webcalendar',
			$param => $event->id()->value(),
		];
		if ( $event->recurrence()->isRepeating() ) {
			$args['webcal_occurrence'] = $event->start()->format( $event->isAllDay() ? 'Y-m-d' : 'Y-m-d\TH:i:s' );
		}
		if ( '' !== $return_url ) {
			$args['webcal_return'] = $return_url;
		}

		return admin_url( 'admin.php' ) . '?' . http_build_query( $args, '', '&', PHP_QUERY_RFC3986 );
	}

	/**
	 * Generate the permalink URL for an event.
	 *
	 * @param Event $event The event entity.
	 * @return string
	 */
	public static function get_event_url( Event $event, ?\DateTimeImmutable $occurrence_date = null ): string {
		$mode = self::get_mode();

		if ( $mode === 'off' ) {
			return '';
		}

		if ( $mode === 'public' && $event->access()->value !== 'P' ) {
			return '';
		}

		// Respect creator opt-out
		if ( self::creator_opted_out( $event->createdBy() ) ) {
			return '';
		}

		$slug = sanitize_title( $event->name() );
		$id   = $event->id()->value();

		$url = home_url( 'webcalendar/event/' . $id . '-' . $slug . '/' );

		// Append occurrence date for recurring events so the single event page
		// shows the correct instance date instead of the base event's original date.
		if ( $occurrence_date !== null && $event->recurrence()->isRepeating() ) {
			$url = add_query_arg( 'date', $occurrence_date->format( 'Y-m-d' ), $url );
		}

		return $url;
	}
	/**
	 * The event's venue, or null when it has none or the row is gone.
	 *
	 * A deleted venue leaves cal_venue_id pointing at nothing; the page still
	 * has to render.
	 */
	private static function venue_for( \WebCalendar\Core\Domain\Entity\Event $event ): ?\WebCalendar\Core\Domain\Entity\Venue {
		$id = $event->venueId();
		if ( null === $id ) {
			return null;
		}
		try {
			return \WebCalendar\WP\Container::get_instance()->get_venue_repository()->findById( $id );
		} catch ( \Exception $e ) {
			return null;
		}
	}

	/**
	 * The event's organizer, or null when it has none or the row is gone.
	 */
	private static function organizer_for( \WebCalendar\Core\Domain\Entity\Event $event ): ?\WebCalendar\Core\Domain\Entity\Organizer {
		$id = $event->organizerId();
		if ( null === $id ) {
			return null;
		}
		try {
			return \WebCalendar\WP\Container::get_instance()->get_organizer_repository()->findById( $id );
		} catch ( \Exception $e ) {
			return null;
		}
	}
	/**
	 * The event's custom field values, paired with their definitions.
	 *
	 * Definition order, definition labels: the stored row knows only a name,
	 * and a page showing "dress_code" where somebody configured "Dress code"
	 * is showing them our database rather than their site. Values whose field
	 * has since been removed are skipped — kept in the table, not displayed.
	 *
	 * @return list<array{label: string, type: string, value: string}>
	 */
	private static function extras_for( \WebCalendar\Core\Domain\Entity\Event $event ): array {
		$fields = \WebCalendar\WP\SiteExtraFields::all();
		if ( array() === $fields ) {
			return array();
		}

		try {
			$values = \WebCalendar\WP\Container::get_instance()
				->get_site_extra_service()
				->getExtrasForEvent( $event->id()->value() );
		} catch ( \Exception $e ) {
			return array();
		}

		$rows = array();
		foreach ( $fields as $field ) {
			$value = $values[ $field['name'] ] ?? '';
			if ( ! is_scalar( $value ) || '' === (string) $value ) {
				continue;
			}
			$rows[] = array(
				'label' => $field['label'],
				'type'  => $field['type'],
				'value' => (string) $value,
			);
		}

		return $rows;
	}
}
