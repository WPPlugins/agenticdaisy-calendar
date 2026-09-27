<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 27-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Parser;

use WebCalendarDeps\Icalendar\Component\VCalendar;
use WebCalendarDeps\Icalendar\Exception\ParseException;
use WebCalendarDeps\Icalendar\Validation\ValidationError;

/**
 * Main parser interface for iCalendar data
 */
interface ParserInterface
{
    /**
     * Parse iCalendar data string
     *
     * @throws ParseException with error code ICAL-PARSE-XXX
     */
    public function parse(string $data): VCalendar;

    /**
     * Parse from file
     *
     * @throws ParseException with error code ICAL-PARSE-XXX or ICAL-IO-XXX
     */
    public function parseFile(string $filepath): VCalendar;

    /**
     * Set strict mode (throw on unknown props/params)
     */
    public function setStrict(bool $strict): void;

    /**
     * Get last parse errors (non-fatal)
     *
     * @return ValidationError[]
     */
    public function getErrors(): array;
}
