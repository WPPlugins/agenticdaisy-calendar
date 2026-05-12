<?php
declare(strict_types=1);

namespace WebCalendar\WP\Integrations\Divi;

defined( 'ABSPATH' ) || exit;

/**
 * Coordinates Divi Builder integration for WebCalendar.
 *
 * Registers both calendar modules and ensures frontend assets are enqueued
 * when Divi renders content containing WebCalendar modules.
 */
final class DiviIntegration {

	/**
	 * Hook into Divi's module registration lifecycle.
	 */
	public function init(): void {
		add_action( 'et_builder_ready', [ $this, 'register_modules' ] );
		add_action( 'wp_enqueue_scripts', [ $this, 'enqueue_assets' ] );
	}

	/**
	 * Load and instantiate both WebCalendar Divi modules.
	 */
	/**
	 * Divi modules self-register via ET_Builder_Module's constructor.
	 * The instances are managed by Divi's internal registry.
	 */
	public function register_modules(): void {
		/** @phpstan-ignore new.resultUnused */
		new CalendarModule();
		/** @phpstan-ignore new.resultUnused */
		new UpcomingEventsModule();
	}

	/**
	 * Enqueue frontend JS/CSS on pages built with Divi.
	 *
	 * Only called when ET_CORE_VERSION is defined (Divi is active),
	 * so et_core_is_fb_enabled() is always available.
	 */
	public function enqueue_assets(): void {
		wp_enqueue_script( 'webcal-frontend' );
		wp_enqueue_style( 'webcal-frontend' );
	}
}
