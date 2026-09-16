<?php
declare(strict_types=1);

namespace WebCalendar\WP\Admin;

defined( 'ABSPATH' ) || exit;

/**
 * AI / MCP integration admin page.
 *
 * Provides a dedicated admin page explaining MCP, showing status,
 * listing available tools, and offering a "Try It" button.
 *
 * @psalm-suppress UnusedClass -- instantiated dynamically in Plugin.php when MCP is enabled
 */
final class AiPage {

	/**
	 * Initialize the AI page.
	 */
	public function init(): void {
		add_action( 'admin_menu', [ $this, 'add_submenu_page' ], 15, 0 );
		/** @psalm-suppress HookInvalidArgs -- wp_ajax_ hooks pass no arguments */
		add_action( 'wp_ajax_webcal_mcp_test', [ $this, 'handle_ajax_test' ], 10, 0 );
	}

	/**
	 * Add the AI submenu page.
	 */
	public function add_submenu_page(): void {
		add_submenu_page(
			'webcalendar',
			__( 'AI', 'agenticdaisy-calendar' ),
			__( 'AI', 'agenticdaisy-calendar' ),
			\webcal_mcp_capability(),
			'webcalendar-ai',
			[ $this, 'render_page' ]
		);
	}

	/**
	 * Render the AI admin page.
	 */
	public function render_page(): void {
		$is_wp69    = function_exists( 'wp_register_ability' );
		$is_enabled = $this->is_mcp_enabled();
		$site_url   = home_url( '/wp-json/' );
		$nonce      = wp_create_nonce( 'webcal_mcp_test' );
		$has_app_pw = $this->user_has_application_password();
		?>
	<div class="wrap">
		<h1><?php esc_html_e( 'AI Integration', 'agenticdaisy-calendar' ); ?></h1>

		<?php $this->render_what_is_mcp_section(); ?>
		<?php $this->render_quickstart_checklist( $is_enabled, $has_app_pw ); ?>
		<?php $this->render_prompt_examples(); ?>
		<?php $this->render_status_section( $is_wp69, $is_enabled ); ?>
		<?php $this->render_compatible_clients(); ?>
		<?php $this->render_tools_table(); ?>
		<?php $this->render_configuration_section( $site_url ); ?>
		<?php $this->render_try_it_section(); ?>
		<?php $this->render_curl_section( $site_url ); ?>
	</div>
		<?php
		wp_enqueue_script(
			'webcal-admin-ai-page',
			WEBCALENDAR_WP_URL . 'includes/js/admin-ai-page.js',
			[],
			WEBCALENDAR_WP_VERSION,
			true
		);
		wp_localize_script(
			'webcal-admin-ai-page',
			'webcalAiPage',
			[
				'copied'   => __( 'Copied!', 'agenticdaisy-calendar' ),
				'copy'     => __( 'Copy', 'agenticdaisy-calendar' ),
				'running'  => __( 'Running...', 'agenticdaisy-calendar' ),
				'error'    => __( 'Error: ', 'agenticdaisy-calendar' ),
				'runLabel' => __( 'Run webcalendar_get_calendar_info', 'agenticdaisy-calendar' ),
				'nonce'    => $nonce,
				'ajaxUrl'  => admin_url( 'admin-ajax.php' ),
			]
		);
	}

	/**
	 * Render the "What is MCP?" section.
	 */
	private function render_what_is_mcp_section(): void {
		?>
	<div class="card" style="max-width:800px;margin-top:20px;">
		<h2><?php esc_html_e( 'What is MCP?', 'agenticdaisy-calendar' ); ?></h2>
		<p>
		<?php esc_html_e( 'The Model Context Protocol (MCP) is an open standard that lets AI assistants like Claude, ChatGPT, and others interact with your applications. When MCP is enabled, AI assistants can read, create, update, and delete calendar events on your behalf.', 'agenticdaisy-calendar' ); ?>
		</p>
		<p>
		<?php esc_html_e( 'WebCalendar includes a built-in MCP server that exposes calendar tools over the Streamable HTTP transport. AI clients connect directly to your site — no additional plugins required.', 'agenticdaisy-calendar' ); ?>
		</p>
	</div>
		<?php
	}

	/**
	 * Render the quick-start checklist with auto-detected status.
	 *
	 * @param bool $is_enabled  Whether MCP is enabled in settings.
	 * @param bool $has_app_pw  Whether the current user has an Application Password.
	 */
	private function render_quickstart_checklist( bool $is_enabled, bool $has_app_pw ): void {
		$settings_url = admin_url( 'admin.php?page=webcalendar-settings' );
		$profile_url  = admin_url( 'profile.php#application-passwords-section' );
		$check        = '<span style="color:#00a32a;font-size:18px;vertical-align:middle;">&#10003;</span>';
		$pending      = '<span style="color:#c3c4c7;font-size:18px;vertical-align:middle;">&#9675;</span>';
		?>
	<div class="card" style="max-width:800px;">
		<h2><?php esc_html_e( 'Get Connected in 3 Steps', 'agenticdaisy-calendar' ); ?></h2>
		<ol style="font-size:14px;line-height:2.2;margin-left:8px;list-style:none;padding:0;">
		<li>
			<?php echo $is_enabled ? $check : $pending; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- static HTML ?>
			<strong><?php esc_html_e( 'Step 1:', 'agenticdaisy-calendar' ); ?></strong>
			<?php if ( $is_enabled ) : ?>
				<?php esc_html_e( 'MCP is enabled', 'agenticdaisy-calendar' ); ?> &#10003;
			<?php else : ?>
			<a href="<?php echo esc_url( $settings_url ); ?>"><?php esc_html_e( 'Enable MCP in Settings', 'agenticdaisy-calendar' ); ?></a>
			<?php endif; ?>
		</li>
		<li>
			<?php echo $has_app_pw ? $check : $pending; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- static HTML ?>
			<strong><?php esc_html_e( 'Step 2:', 'agenticdaisy-calendar' ); ?></strong>
			<?php if ( $has_app_pw ) : ?>
				<?php esc_html_e( 'Application Password created', 'agenticdaisy-calendar' ); ?> &#10003;
			<?php else : ?>
			<a href="<?php echo esc_url( $profile_url ); ?>"><?php esc_html_e( 'Create an Application Password', 'agenticdaisy-calendar' ); ?></a>
			<?php endif; ?>
		</li>
		<li>
			<?php echo $pending; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- static HTML ?>
			<strong><?php esc_html_e( 'Step 3:', 'agenticdaisy-calendar' ); ?></strong>
			<?php esc_html_e( 'Add the mcp.json config to your AI client (see Configuration below)', 'agenticdaisy-calendar' ); ?>
		</li>
		</ol>
	</div>
		<?php
	}

	/**
	 * Render example prompts users can try with their AI assistant.
	 */
	private function render_prompt_examples(): void {
		$prompts = $this->get_prompt_examples();
		?>
	<div class="card" style="max-width:800px;">
		<h2><?php esc_html_e( 'What Can You Do With It?', 'agenticdaisy-calendar' ); ?></h2>
		<p><?php esc_html_e( 'Once connected, try typing prompts like these into your AI assistant:', 'agenticdaisy-calendar' ); ?></p>
		<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:10px;">
		<?php foreach ( $prompts as $prompt ) : ?>
			<div style="background:#f6f7f7;border:1px solid #dcdcde;border-radius:6px;padding:12px 16px;display:flex;align-items:flex-start;gap:10px;">
			<span style="font-size:20px;line-height:1;flex-shrink:0;"><?php echo esc_html( $prompt['icon'] ); ?></span>
			<div>
				<div style="font-style:italic;color:#1d2327;">&ldquo;<?php echo esc_html( $prompt['text'] ); ?>&rdquo;</div>
				<div style="font-size:12px;color:#646970;margin-top:4px;"><?php echo esc_html( $prompt['tool'] ); ?></div>
			</div>
			</div>
		<?php endforeach; ?>
		</div>
	</div>
		<?php
	}

	/**
	 * Render the compatible AI clients section.
	 */
	private function render_compatible_clients(): void {
		$clients = $this->get_compatible_clients();
		?>
	<div class="card" style="max-width:800px;">
		<h2><?php esc_html_e( 'Compatible AI Clients', 'agenticdaisy-calendar' ); ?></h2>
		<p><?php esc_html_e( 'Any MCP-compatible client can connect to your calendar. Popular options include:', 'agenticdaisy-calendar' ); ?></p>
		<table class="widefat striped" style="max-width:600px;">
		<thead>
			<tr>
			<th><?php esc_html_e( 'Client', 'agenticdaisy-calendar' ); ?></th>
			<th><?php esc_html_e( 'Type', 'agenticdaisy-calendar' ); ?></th>
			<th><?php esc_html_e( 'Config File', 'agenticdaisy-calendar' ); ?></th>
			</tr>
		</thead>
		<tbody>
			<?php foreach ( $clients as $client ) : ?>
			<tr>
				<td><strong><?php echo esc_html( $client['name'] ); ?></strong></td>
				<td><?php echo esc_html( $client['type'] ); ?></td>
				<td><code><?php echo esc_html( $client['config'] ); ?></code></td>
			</tr>
			<?php endforeach; ?>
		</tbody>
		</table>
	</div>
		<?php
	}

	/**
	 * Render the status section.
	 *
	 * @param bool $is_wp69    Whether WP 6.9+ Abilities API is available.
	 * @param bool $is_enabled Whether MCP is enabled in settings.
	 */
	private function render_status_section( bool $is_wp69, bool $is_enabled ): void {
		$settings_url = admin_url( 'admin.php?page=webcalendar-settings' );
		$mcp_url      = rest_url( 'webcal/v1/mcp' );
		?>
	<div class="card" style="max-width:800px;">
		<h2><?php esc_html_e( 'Status', 'agenticdaisy-calendar' ); ?></h2>
		<table class="widefat striped" style="max-width:600px;">
		<tbody>
			<tr>
			<td><strong><?php esc_html_e( 'MCP Server', 'agenticdaisy-calendar' ); ?></strong></td>
			<td>
				<?php if ( $is_enabled ) : ?>
				<span style="color:#00a32a;">&#10003; <?php esc_html_e( 'Active', 'agenticdaisy-calendar' ); ?></span>
				<?php else : ?>
				<span style="color:#d63638;">&#10007; <?php esc_html_e( 'Disabled', 'agenticdaisy-calendar' ); ?></span>
				<?php endif; ?>
				&mdash;
				<a href="<?php echo esc_url( $settings_url ); ?>">
				<?php esc_html_e( 'Change in Settings', 'agenticdaisy-calendar' ); ?>
				</a>
			</td>
			</tr>
			<tr>
			<td><strong><?php esc_html_e( 'MCP Endpoint', 'agenticdaisy-calendar' ); ?></strong></td>
			<td>
				<?php if ( $is_enabled ) : ?>
				<code><?php echo esc_html( $mcp_url ); ?></code>
				<?php else : ?>
				<em><?php esc_html_e( 'Enable MCP to activate the endpoint.', 'agenticdaisy-calendar' ); ?></em>
				<?php endif; ?>
			</td>
			</tr>
			<tr>
			<td><strong><?php esc_html_e( 'Tool Access', 'agenticdaisy-calendar' ); ?></strong></td>
			<td>
				<?php if ( $this->is_read_only() ) : ?>
				<span style="color:#bd8600;">&#128274; <?php esc_html_e( 'Read-only', 'agenticdaisy-calendar' ); ?></span>
				&mdash; <span style="color:#787c82;"><?php esc_html_e( 'assistants can view but not create, edit, or delete events', 'agenticdaisy-calendar' ); ?></span>
				<?php else : ?>
				<span style="color:#00a32a;">&#10003; <?php esc_html_e( 'Full (read &amp; write)', 'agenticdaisy-calendar' ); ?></span>
				<?php endif; ?>
				&mdash;
				<a href="<?php echo esc_url( $settings_url ); ?>">
				<?php esc_html_e( 'Change in Settings', 'agenticdaisy-calendar' ); ?>
				</a>
			</td>
			</tr>
			<tr>
			<td><strong><?php esc_html_e( 'WordPress Abilities API', 'agenticdaisy-calendar' ); ?></strong></td>
			<td>
				<?php if ( $is_wp69 ) : ?>
				<span style="color:#00a32a;">&#10003; <?php esc_html_e( 'Active', 'agenticdaisy-calendar' ); ?></span>
				&mdash; <span style="color:#787c82;"><?php esc_html_e( 'tools also registered as WordPress abilities', 'agenticdaisy-calendar' ); ?></span>
				<?php else : ?>
				<span style="color:#787c82;"><?php esc_html_e( 'Not available (WP 6.9+)', 'agenticdaisy-calendar' ); ?></span>
				&mdash; <em><?php esc_html_e( 'not required — the MCP server works without it', 'agenticdaisy-calendar' ); ?></em>
				<?php endif; ?>
			</td>
			</tr>
		</tbody>
		</table>
	</div>
		<?php
	}

	/**
	 * Render the available tools table.
	 */
	private function render_tools_table(): void {
		$tools     = $this->get_tools_data();
		$read_only = $this->is_read_only();
		?>
	<div class="card" style="max-width:800px;">
		<h2><?php esc_html_e( 'Available Tools', 'agenticdaisy-calendar' ); ?></h2>
		<p><?php esc_html_e( 'These tools are exposed via the built-in MCP server when enabled.', 'agenticdaisy-calendar' ); ?></p>
		<?php if ( $read_only ) : ?>
		<p style="padding:8px 12px;background:#fcf9e8;border-left:4px solid #dba617;">
			<strong><?php esc_html_e( 'Read-only mode is on.', 'agenticdaisy-calendar' ); ?></strong>
			<?php
			$settings_url = admin_url( 'admin.php?page=webcalendar-settings' );
			printf(
				/* translators: %s: URL to the settings page. */
				esc_html__( 'The create, update, and delete tools are disabled and hidden from assistants. %s', 'agenticdaisy-calendar' ),
				'<a href="' . esc_url( $settings_url ) . '">' . esc_html__( 'Change in Settings', 'agenticdaisy-calendar' ) . '</a>'
			);
			?>
		</p>
		<?php endif; ?>
		<table class="widefat striped">
		<thead>
			<tr>
			<th><?php esc_html_e( 'Tool', 'agenticdaisy-calendar' ); ?></th>
			<th><?php esc_html_e( 'Type', 'agenticdaisy-calendar' ); ?></th>
			<th><?php esc_html_e( 'Description', 'agenticdaisy-calendar' ); ?></th>
			<th><?php esc_html_e( 'Required Inputs', 'agenticdaisy-calendar' ); ?></th>
			<th><?php esc_html_e( 'Permission', 'agenticdaisy-calendar' ); ?></th>
			</tr>
		</thead>
		<tbody>
			<?php
			foreach ( $tools as $tool ) :
				$disabled = $read_only && $tool['mutating'];
				?>
			<tr<?php echo $disabled ? ' style="opacity:0.5;"' : ''; ?>>
				<td><code><?php echo esc_html( $tool['name'] ); ?></code></td>
				<td>
					<?php if ( $tool['mutating'] ) : ?>
						<?php if ( $disabled ) : ?>
							<span style="color:#d63638;"><?php esc_html_e( 'Write — disabled', 'agenticdaisy-calendar' ); ?></span>
						<?php else : ?>
							<span style="color:#bd8600;"><?php esc_html_e( 'Write', 'agenticdaisy-calendar' ); ?></span>
						<?php endif; ?>
					<?php else : ?>
						<span style="color:#2271b1;"><?php esc_html_e( 'Read', 'agenticdaisy-calendar' ); ?></span>
					<?php endif; ?>
				</td>
				<td><?php echo esc_html( $tool['description'] ); ?></td>
				<td><?php echo $tool['required'] !== '' ? '<code>' . esc_html( $tool['required'] ) . '</code>' : '<em>' . esc_html__( 'None', 'agenticdaisy-calendar' ) . '</em>'; ?></td>
				<td><code><?php echo esc_html( $tool['permission'] ); ?></code></td>
			</tr>
			<?php endforeach; ?>
		</tbody>
		</table>
	</div>
		<?php
	}

	/**
	 * Render the configuration section with sample mcp.json.
	 *
	 * @param string $site_url The site REST API URL.
	 */
	private function render_configuration_section( string $site_url ): void {
		$endpoint = rtrim( $site_url, '/' ) . '/webcal/v1/mcp';

		// The Bearer and Basic configs are identical apart from the scheme word;
		// build both from one shape. Bearer is shown by default (the MCP-standard
		// scheme); Basic is offered in a collapsed section for clients that need it.
		$build_config    = static function ( string $scheme ) use ( $endpoint ): string {
			return (string) wp_json_encode(
				[
					'mcpServers' => [
						'webcalendar' => [
							'url'     => $endpoint,
							'headers' => [
								'Authorization' => $scheme . ' YOUR_BASE64_ENCODED_CREDENTIALS',
							],
						],
					],
				],
				JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES
			);
		};
		$mcp_json_bearer = $build_config( 'Bearer' );
		$mcp_json_basic  = $build_config( 'Basic' );
		?>
	<div class="card" style="max-width:800px;">
		<h2><?php esc_html_e( 'Configuration', 'agenticdaisy-calendar' ); ?></h2>
		<p>
		<?php esc_html_e( 'To connect an AI assistant to your calendar, add the following to your MCP client configuration (e.g. Claude Desktop\'s mcp.json):', 'agenticdaisy-calendar' ); ?>
		</p>
		<div style="position:relative;">
		<pre id="webcal-mcp-json" style="background:#f0f0f1;padding:12px;border:1px solid #c3c4c7;border-radius:4px;overflow-x:auto;"><code><?php echo esc_html( $mcp_json_bearer ); ?></code></pre>
		<button type="button" class="button button-small" onclick="webcalCopyText('webcal-mcp-json',this)" style="position:absolute;top:8px;right:8px;">
			<?php esc_html_e( 'Copy', 'agenticdaisy-calendar' ); ?>
		</button>
		</div>
		<p>
		<strong><?php esc_html_e( 'Authentication:', 'agenticdaisy-calendar' ); ?></strong>
		<?php
		printf(
			/* translators: %s: URL path to WP Application Passwords */
			esc_html__( 'Replace YOUR_BASE64_ENCODED_CREDENTIALS with your Base64-encoded "username:application_password" string. Create an Application Password at %s, then encode it:', 'agenticdaisy-calendar' ),
			'<a href="' . esc_url( admin_url( 'profile.php#application-passwords-section' ) ) . '">' . esc_html__( 'Users &rarr; Profile &rarr; Application Passwords', 'agenticdaisy-calendar' ) . '</a>'
		);
		?>
		</p>
		<pre style="background:#f0f0f1;padding:8px;border:1px solid #c3c4c7;border-radius:4px;margin:0 0 12px;"><code>echo -n "your_username:xxxx xxxx xxxx xxxx xxxx xxxx" | base64</code></pre>
		<details style="margin:0 0 12px;">
			<summary style="cursor:pointer; color:#2271b1;"><?php esc_html_e( 'Prefer Basic auth?', 'agenticdaisy-calendar' ); ?></summary>
			<p style="margin:8px 0;">
			<?php esc_html_e( 'Some clients use Basic auth instead of a Bearer token. The credential value is identical — only the scheme word differs:', 'agenticdaisy-calendar' ); ?>
			</p>
			<div style="position:relative;">
			<pre id="webcal-mcp-json-basic" style="background:#f0f0f1;padding:12px;border:1px solid #c3c4c7;border-radius:4px;overflow-x:auto;"><code><?php echo esc_html( $mcp_json_basic ); ?></code></pre>
			<button type="button" class="button button-small" onclick="webcalCopyText('webcal-mcp-json-basic',this)" style="position:absolute;top:8px;right:8px;">
				<?php esc_html_e( 'Copy', 'agenticdaisy-calendar' ); ?>
			</button>
			</div>
		</details>
		<p>
		<?php esc_html_e( 'The MCP server is built into WebCalendar — no additional plugins are required.', 'agenticdaisy-calendar' ); ?>
		</p>
		<?php if ( ! is_ssl() ) : ?>
		<div class="notice notice-warning inline" style="margin:12px 0 0;">
			<p>
			<strong><?php esc_html_e( 'HTTP detected:', 'agenticdaisy-calendar' ); ?></strong>
			<?php esc_html_e( 'WordPress disables Application Passwords on non-HTTPS sites. For local development, add this to your theme\'s functions.php or a mu-plugin:', 'agenticdaisy-calendar' ); ?>
			</p>
			<pre style="background:#f0f0f1;padding:8px;border:1px solid #c3c4c7;border-radius:4px;margin:8px 0;"><code>add_filter( 'wp_is_application_passwords_available', '__return_true' );</code></pre>
		</div>
		<?php endif; ?>
	</div>
		<?php
	}

	/**
	 * Render the "Try It" section with an AJAX test button.
	 */
	private function render_try_it_section(): void {
		?>
	<div class="card" style="max-width:800px;">
		<h2><?php esc_html_e( 'Try It', 'agenticdaisy-calendar' ); ?></h2>
		<p><?php esc_html_e( 'Click the button below to test the webcalendar_get_calendar_info tool. This calls the same code that AI assistants use.', 'agenticdaisy-calendar' ); ?></p>
		<button type="button" class="button button-primary" id="webcal-mcp-test-btn">
		<?php esc_html_e( 'Run webcalendar_get_calendar_info', 'agenticdaisy-calendar' ); ?>
		</button>
		<div id="webcal-mcp-test-result" style="margin-top:12px;display:none;">
		<pre style="background:#f0f0f1;padding:12px;border:1px solid #c3c4c7;border-radius:4px;overflow-x:auto;"><code id="webcal-mcp-test-output"></code></pre>
		</div>
	</div>
		<?php
	}

	/**
	 * Render the curl example section.
	 *
	 * @param string $site_url The site REST API URL.
	 */
	private function render_curl_section( string $site_url ): void {
		$mcp_url  = rtrim( $site_url, '/' ) . '/webcal/v1/mcp';
		$curl_cmd = "curl -s -X POST \\\n  -H \"Content-Type: application/json\" \\\n  -H \"Authorization: Basic YOUR_BASE64_CREDENTIALS\" \\\n  -d '{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/list\"}' \\\n  \"" . $mcp_url . '" | python3 -m json.tool';
		?>
	<div class="card" style="max-width:800px;">
		<h2><?php esc_html_e( 'curl Example', 'agenticdaisy-calendar' ); ?></h2>
		<p><?php esc_html_e( 'Test the MCP server directly from your terminal:', 'agenticdaisy-calendar' ); ?></p>
		<div style="position:relative;">
		<pre id="webcal-curl-example" style="background:#f0f0f1;padding:12px;border:1px solid #c3c4c7;border-radius:4px;overflow-x:auto;"><code><?php echo esc_html( $curl_cmd ); ?></code></pre>
		<button type="button" class="button button-small" onclick="webcalCopyText('webcal-curl-example',this)" style="position:absolute;top:8px;right:8px;">
			<?php esc_html_e( 'Copy', 'agenticdaisy-calendar' ); ?>
		</button>
		</div>
		<p><?php esc_html_e( 'Replace YOUR_BASE64_CREDENTIALS with your Base64-encoded "username:application_password" string.', 'agenticdaisy-calendar' ); ?></p>
	</div>
		<?php
	}

	/**
	 * Handle the AJAX test request.
	 *
	 * Performs a lightweight calendar info query (30-day window) to verify
	 * that the MCP tool pipeline works without hitting query limits.
	 */
	public function handle_ajax_test(): void {
		check_ajax_referer( 'webcal_mcp_test' );

		if ( ! current_user_can( \webcal_mcp_capability() ) ) {
			wp_send_json_error( [ 'message' => __( 'Permission denied.', 'agenticdaisy-calendar' ) ] );
		}

		try {
			$container     = \WebCalendar\WP\Container::get_instance();
			$event_service = $container->get_event_service();
			$category_svc  = $container->get_category_service();
			$user_login    = is_user_logged_in() ? wp_get_current_user()->user_login : '';

			$now   = new \DateTimeImmutable();
			$range = new \WebCalendar\Core\Domain\ValueObject\DateRange(
				$now,
				$now->modify( '+30 days' )
			);

			// A count for the diagnostics panel, behind webcal_mcp_capability.
			$events     = $event_service->getEventsInDateRange(
				$range,
				\WebCalendar\Core\Domain\ValueObject\EventScope::administrative()
			);
			$total      = count( iterator_to_array( $events ) );
			$categories = $category_svc->getCategoriesForUser( $user_login );

			wp_send_json_success(
				[
					'plugin_version'        => defined( 'WEBCALENDAR_WP_VERSION' ) ? WEBCALENDAR_WP_VERSION : 'unknown',
					'total_events_next_30d' => $total,
					'total_categories'      => count( $categories ),
					'time_format'           => get_option( 'webcal_config_TIME_FORMAT', '12' ),
					'site_name'             => get_bloginfo( 'name' ),
					'mcp_tools_registered'  => count( ( new \WebCalendar\WP\MCP\McpServer( new \WebCalendar\WP\Abilities() ) )->get_tool_names() ),
					'status'                => __( 'MCP tools are working correctly.', 'agenticdaisy-calendar' ),
				]
			);
		} catch ( \Exception $e ) {
			wp_send_json_error( [ 'message' => __( 'Test failed: ', 'agenticdaisy-calendar' ) . $e->getMessage() ] );
		}
	}

	/**
	 * Check whether MCP is enabled in settings.
	 *
	 * @return bool
	 */
	private function is_mcp_enabled(): bool {
		$raw = get_option( 'webcal_enable_mcp', 'yes' );
		return is_scalar( $raw ) && (string) $raw === 'yes';
	}

	/**
	 * Check whether AI read-only mode is enabled.
	 *
	 * Mirrors McpServer::is_read_only() (option + filter) so the panel shows the
	 * same effective state the server enforces.
	 *
	 * @return bool
	 */
	private function is_read_only(): bool {
		$raw     = get_option( 'webcal_mcp_read_only', 'no' );
		$enabled = is_scalar( $raw ) && (string) $raw === 'yes';

		/** This filter is documented in src/MCP/McpServer.php */
		return (bool) apply_filters( 'webcal_mcp_read_only', $enabled );
	}

	/**
	 * Get structured data for the available tools table.
	 *
	 * @return array<int, array{name: string, description: string, required: string, permission: string, mutating: bool}>
	 */
	private function get_tools_data(): array {
		return [
			[
				'name'        => 'webcalendar_list_events',
				'description' => __( 'Retrieve calendar events within a date range, optionally filtered by user or category.', 'agenticdaisy-calendar' ),
				'required'    => 'start_date, end_date',
				'permission'  => 'webcal_can_view',
				'mutating'    => false,
			],
			[
				'name'        => 'webcalendar_get_event',
				'description' => __( 'Retrieve full details of a single calendar event by its ID.', 'agenticdaisy-calendar' ),
				'required'    => 'event_id',
				'permission'  => 'webcal_can_view',
				'mutating'    => false,
			],
			[
				'name'        => 'webcalendar_list_users',
				'description' => __( 'List calendar users and shared/remote calendars (login, name, type) for use in the user filter and participant fields.', 'agenticdaisy-calendar' ),
				'required'    => '',
				'permission'  => 'webcal_can_view',
				'mutating'    => false,
			],
			[
				'name'        => 'webcalendar_create_event',
				'description' => __( 'Create a new calendar event with title, date/time, location, and optional recurrence.', 'agenticdaisy-calendar' ),
				'required'    => 'title, start',
				'permission'  => 'webcal_can_edit',
				'mutating'    => true,
			],
			[
				'name'        => 'webcalendar_update_event',
				'description' => __( 'Update an existing calendar event. Only provided fields are changed.', 'agenticdaisy-calendar' ),
				'required'    => 'event_id',
				'permission'  => 'webcal_can_edit',
				'mutating'    => true,
			],
			[
				'name'        => 'webcalendar_delete_event',
				'description' => __( 'Permanently delete a calendar event by ID.', 'agenticdaisy-calendar' ),
				'required'    => 'event_id',
				'permission'  => 'webcal_can_delete',
				'mutating'    => true,
			],
			[
				'name'        => 'webcalendar_list_categories',
				'description' => __( 'Retrieve all event categories with their names and colors.', 'agenticdaisy-calendar' ),
				'required'    => '',
				'permission'  => 'webcal_can_view',
				'mutating'    => false,
			],
			[
				'name'        => 'webcalendar_get_calendar_info',
				'description' => __( 'Get general calendar information including total events, categories, and configuration.', 'agenticdaisy-calendar' ),
				'required'    => '',
				'permission'  => 'webcal_can_view',
				'mutating'    => false,
			],
		];
	}

	/**
	 * Check whether the current user has at least one Application Password.
	 *
	 * @return bool
	 */
	private function user_has_application_password(): bool {
		if ( ! function_exists( 'WP_Application_Passwords' ) && ! class_exists( 'WP_Application_Passwords' ) ) {
			return false;
		}
		$user_id   = get_current_user_id();
		$passwords = \WP_Application_Passwords::get_user_application_passwords( $user_id );
		return count( $passwords ) > 0;
	}

	/**
	 * Get example prompts for the prompt examples section.
	 *
	 * @return array<int, array{icon: string, text: string, tool: string}>
	 */
	private function get_prompt_examples(): array {
		return [
			[
				'icon' => "\xF0\x9F\x93\x85",
				'text' => __( 'What\'s on my calendar next week?', 'agenticdaisy-calendar' ),
				'tool' => __( 'Uses: webcalendar_list_events', 'agenticdaisy-calendar' ),
			],
			[
				'icon' => "\xE2\x9C\x8F\xEF\xB8\x8F",
				'text' => __( 'Schedule a team standup every weekday at 9am starting Monday', 'agenticdaisy-calendar' ),
				'tool' => __( 'Uses: webcalendar_create_event with recurrence', 'agenticdaisy-calendar' ),
			],
			[
				'icon' => "\xF0\x9F\x94\x8D",
				'text' => __( 'Show me the details for event #42', 'agenticdaisy-calendar' ),
				'tool' => __( 'Uses: webcalendar_get_event', 'agenticdaisy-calendar' ),
			],
			[
				'icon' => "\xF0\x9F\x94\x84",
				'text' => __( 'Move Friday\'s design review to Monday at 2pm', 'agenticdaisy-calendar' ),
				'tool' => __( 'Uses: webcalendar_list_events + webcalendar_update_event', 'agenticdaisy-calendar' ),
			],
			[
				'icon' => "\xF0\x9F\x97\x82\xEF\xB8\x8F",
				'text' => __( 'What categories do we have?', 'agenticdaisy-calendar' ),
				'tool' => __( 'Uses: webcalendar_list_categories', 'agenticdaisy-calendar' ),
			],
			[
				'icon' => "\xF0\x9F\x93\x8A",
				'text' => __( 'Give me a summary of our calendar setup', 'agenticdaisy-calendar' ),
				'tool' => __( 'Uses: webcalendar_get_calendar_info', 'agenticdaisy-calendar' ),
			],
		];
	}

	/**
	 * Get compatible AI client data.
	 *
	 * @return array<int, array{name: string, type: string, config: string}>
	 */
	private function get_compatible_clients(): array {
		return [
			[
				'name'   => 'Claude Desktop',
				'type'   => __( 'Desktop app', 'agenticdaisy-calendar' ),
				'config' => 'claude_desktop_config.json',
			],
			[
				'name'   => 'Claude Code',
				'type'   => __( 'CLI / Terminal', 'agenticdaisy-calendar' ),
				'config' => '~/.claude.json',
			],
			[
				'name'   => 'Cursor',
				'type'   => __( 'Code editor', 'agenticdaisy-calendar' ),
				'config' => '.cursor/mcp.json',
			],
			[
				'name'   => 'Windsurf',
				'type'   => __( 'Code editor', 'agenticdaisy-calendar' ),
				'config' => '~/.codeium/windsurf/mcp_config.json',
			],
			[
				'name'   => 'VS Code + Copilot',
				'type'   => __( 'Code editor', 'agenticdaisy-calendar' ),
				'config' => '.vscode/mcp.json',
			],
			[
				'name'   => __( 'Any MCP client', 'agenticdaisy-calendar' ),
				'type'   => __( 'Various', 'agenticdaisy-calendar' ),
				'config' => 'mcp.json',
			],
		];
	}
}
