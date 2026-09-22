<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 22-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Writer\ValueWriter;

/**
 * Writer for URI values
 */
class UriWriter implements ValueWriterInterface
{
    #[\Override]
    public function write(mixed $value): string
    {
        if (!is_string($value)) {
            throw new \InvalidArgumentException('UriWriter expects string, got ' . gettype($value));
        }

        return $value;
    }

    #[\Override]
    public function getType(): string
    {
        return 'URI';
    }

    #[\Override]
    public function canWrite(mixed $value): bool
    {
        return is_string($value);
    }
}