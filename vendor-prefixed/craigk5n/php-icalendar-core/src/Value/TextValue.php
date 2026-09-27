<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 27-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Value;

/**
 * Simple string value implementation
 */
class TextValue implements ValueInterface
{
    public function __construct(private string $value) {}

    #[\Override]
    public function getType(): string
    {
        return 'TEXT';
    }

    #[\Override]
    public function getRawValue(): string
    {
        return $this->value;
    }

    #[\Override]
    public function serialize(): string
    {
        return $this->value;
    }

    #[\Override]
    public function isDefault(): bool
    {
        return true;
    }
}
