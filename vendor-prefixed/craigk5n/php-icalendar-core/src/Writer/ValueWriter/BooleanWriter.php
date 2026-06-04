<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 04-June-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Writer\ValueWriter;

/**
 * Writer for BOOLEAN values
 */
class BooleanWriter implements ValueWriterInterface
{
    #[\Override]
    public function write(mixed $value): string
    {
        if (!is_bool($value)) {
            throw new \InvalidArgumentException('BooleanWriter expects bool, got ' . gettype($value));
        }

        return $value ? 'TRUE' : 'FALSE';
    }

    #[\Override]
    public function getType(): string
    {
        return 'BOOLEAN';
    }

    #[\Override]
    public function canWrite(mixed $value): bool
    {
        return is_bool($value);
    }
}