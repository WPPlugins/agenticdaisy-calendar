<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 22-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Writer\ValueWriter;

/**
 * Writer for CAL-ADDRESS values (mailto: URI)
 */
class CalAddressWriter implements ValueWriterInterface
{
    #[\Override]
    public function write(mixed $value): string
    {
        if (!is_string($value)) {
            throw new \InvalidArgumentException('CalAddressWriter expects string, got ' . gettype($value));
        }

        if (!str_starts_with(strtolower($value), 'mailto:')) {
            $value = 'mailto:' . $value;
        }

        return $value;
    }

    #[\Override]
    public function getType(): string
    {
        return 'CAL-ADDRESS';
    }

    #[\Override]
    public function canWrite(mixed $value): bool
    {
        return is_string($value);
    }
}