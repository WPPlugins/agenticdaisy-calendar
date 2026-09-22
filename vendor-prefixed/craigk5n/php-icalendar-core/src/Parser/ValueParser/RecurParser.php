<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 22-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Parser\ValueParser;

use WebCalendarDeps\Icalendar\Exception\ParseException;
use WebCalendarDeps\Icalendar\Recurrence\RRule;
use WebCalendarDeps\Icalendar\Recurrence\RRuleParser;

/**
 * Parser for RECUR values (RRULE) according to RFC 5545 §3.3.10
 */
class RecurParser implements ValueParserInterface
{
    private bool $strict = false;

    #[\Override]
    public function setStrict(bool $strict): void
    {
        $this->strict = $strict;
    }

    /**
     * @param array<string, string> $parameters
     */
    #[\Override]
    public function parse(string $value, array $parameters = []): RRule
    {
        $parser = new RRuleParser();
        $parser->setStrict($this->strict);
        return $parser->parse($value);
    }

    #[\Override]
    public function getType(): string
    {
        return 'RECUR';
    }

    #[\Override]
    public function canParse(string $value): bool
    {
        $parser = new RRuleParser();
        $parser->setStrict($this->strict);
        return $parser->canParse($value);
    }
}