<?php
declare(strict_types=1);

namespace WebCalendar\WP\Integrations\Elementor;

defined( 'ABSPATH' ) || exit;

/**
 * Coordinates Elementor integration for WebCalendar.
 *
 * Registers widget category, both calendar widgets, and ensures frontend
 * assets are enqueued in the Elementor editor preview iframe.
 */
final class ElementorIntegration {

	/**
	 * Hook into Elementor's registration lifecycle.
	 */
	public function init(): void {
		add_action( 'elementor/elements/categories_registered', [ $this, 'register_category' ] );
		add_action( 'elementor/widgets/register', [ $this, 'register_widgets' ] );
		add_action( 'elementor/preview/enqueue_scripts', [ $this, 'enqueue_preview_assets' ] );
		add_action( 'elementor/frontend/after_enqueue_scripts', [ $this, 'enqueue_frontend_assets' ] );
	}

	/**
	 * Add a "WebCalendar" widget category in the Elementor panel.
	 *
	 * @param \Elementor\Elements_Manager $elements_manager Elementor elements manager.
	 */
	public function register_category( $elements_manager ): void {
		$elements_manager->add_category(
			'webcalendar',
			[
				'title' => __( 'WebCalendar', 'agenticdaisy-calendar' ),
				'icon'  => 'eicon-calendar',
			]
		);
	}

	/**
	 * Register both WebCalendar widgets with Elementor.
	 *
	 * @param \Elementor\Widgets_Manager $widgets_manager Elementor widgets manager.
	 */
	public function register_widgets( $widgets_manager ): void {
		$widgets_manager->register( new CalendarWidget() );
		$widgets_manager->register( new UpcomingEventsWidget() );
	}

	/**
	 * Enqueue frontend JS/CSS inside the Elementor editor preview iframe.
	 */
	public function enqueue_preview_assets(): void {
		wp_enqueue_script( 'webcal-frontend' );
		wp_enqueue_style( 'webcal-frontend' );
	}

	/**
	 * Enqueue frontend JS/CSS on Elementor-rendered frontend pages.
	 */
	public function enqueue_frontend_assets(): void {
		wp_enqueue_script( 'webcal-frontend' );
		wp_enqueue_style( 'webcal-frontend' );
	}
}
