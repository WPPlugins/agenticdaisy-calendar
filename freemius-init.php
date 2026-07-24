<?php

/**
 * Freemius SDK initialization.
 *
 * @package WebCalendar
 */
// If this file is called directly, abort.
if ( !defined( 'WPINC' ) ) {
    die;
}
if ( !function_exists( 'webcal_fs' ) ) {
    /**
     * Create a helper function for easy SDK access.
     *
     * @return \Freemius
     */
    function webcal_fs() {
        global $webcal_fs;
        if ( !isset( $webcal_fs ) ) {
            // Include Freemius SDK.
            require_once WEBCALENDAR_WP_PATH . 'freemius/start.php';
            $webcal_fs = fs_dynamic_init( [
                'id'               => '25382',
                'slug'             => 'agenticdaisy-calendar',
                'premium_slug'     => 'agenticdaisy-calendar-pro',
                'type'             => 'plugin',
                'public_key'       => 'pk_9b850a78bcecac735c0a3dfeed6be',
                'is_premium'       => false,
                'premium_suffix'   => 'Pro',
                'has_addons'       => false,
                'has_paid_plans'   => true,
                'is_org_compliant' => true,
                'trial'            => [
                    'days'               => 14,
                    'is_require_payment' => false,
                ],
                'menu'             => [
                    'slug' => 'webcalendar',
                ],
                'is_live'          => true,
            ] );
        }
        return $webcal_fs;
    }

    // Init Freemius.
    webcal_fs();
    /**
     * Signal that Freemius SDK was loaded.
     */
    do_action( 'webcal_fs_loaded' );
}