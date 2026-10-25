<?php
declare(strict_types=1);

namespace WebCalendar\WP;

defined( 'ABSPATH' ) || exit;

/**
 * Fired during plugin deactivation.
 */
class Deactivator {

	/**
	 * Every recurring or one-off cron hook this plugin schedules.
	 *
	 * WordPress does not clean up after a deactivated plugin. A scheduled
	 * hook keeps firing on a site where nothing listens for it any more, and
	 * WP-Cron dutifully reschedules a recurring one each time, so it outlives
	 * deactivation indefinitely — invisible unless somebody inspects the cron
	 * array. Deactivating to troubleshoot should leave nothing running.
	 *
	 * Scheduled by (in order): ReminderProcessor, EmailQueue, Plugin and
	 * Admin\LegacyMigrationTab, Migration\Tec\TecSyncScheduler. Each of them
	 * reschedules itself on the next load, so reactivating restores whatever
	 * the site had turned on. DeactivatorTest reads the schedule calls out of
	 * the source and fails if any hook is missing from this list.
	 */
	public const CRON_HOOKS = [
		'webcal_legacy_migration_cleanup',
		'webcal_process_email_queue',
		'webcal_process_reminders',
		'webcal_purge_pending_rsvps',
		'webcal_sync_remote_calendars',
		'webcal_tec_sync',
	];

	/**
	 * Deactivate the plugin.
	 */
	public static function deactivate(): void {
		foreach ( self::CRON_HOOKS as $hook ) {
			wp_clear_scheduled_hook( $hook );
		}

		flush_rewrite_rules();
	}
}
