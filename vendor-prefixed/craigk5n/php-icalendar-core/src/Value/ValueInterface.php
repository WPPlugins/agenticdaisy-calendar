<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 22-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Value;

/**
 * Interface for all iCalendar value types
 */
interface ValueInterface
{
    /**
     * Get the value type name (e.g., TEXT, DATE-TIME)
     */
    public function getType(): string;

    /**
     * Get the raw value as a string
     */
    public function getRawValue(): string;

    /**
     * Serialize to iCalendar format
     */
    public function serialize(): string;

    /**
     * Check if this value type is the default for a property
     */
    public function isDefault(): bool;
}
