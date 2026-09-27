<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 27-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Value;

/**
 * Abstract base class for all value types
 */
abstract class AbstractValue implements ValueInterface
{
    #[\Override]
    public function isDefault(): bool
    {
        return false;
    }
}
