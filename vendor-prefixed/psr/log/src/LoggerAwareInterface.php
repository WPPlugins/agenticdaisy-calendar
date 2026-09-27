<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 27-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

namespace WebCalendarDeps\Psr\Log;

/**
 * Describes a logger-aware instance.
 */
interface LoggerAwareInterface
{
    /**
     * Sets a logger instance on the object.
     */
    public function setLogger(LoggerInterface $logger): void;
}
