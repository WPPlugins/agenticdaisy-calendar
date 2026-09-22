<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 22-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

namespace WebCalendarDeps\Psr\Log;

/**
 * Basic Implementation of LoggerAwareInterface.
 */
trait LoggerAwareTrait
{
    /**
     * The logger instance.
     */
    protected ?LoggerInterface $logger = null;

    /**
     * Sets a logger.
     */
    public function setLogger(LoggerInterface $logger): void
    {
        $this->logger = $logger;
    }
}
