<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 27-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Component;

use WebCalendarDeps\Icalendar\Component\Traits\UtcOffsetFormatterTrait;
use WebCalendarDeps\Icalendar\Exception\ValidationException;
use WebCalendarDeps\Icalendar\Property\GenericProperty;
use WebCalendarDeps\Icalendar\Value\TextValue;
use WebCalendarDeps\Icalendar\Value\DateTimeValue;

/**
 * DAYLIGHT observance component for VTIMEZONE
 */
class Daylight extends AbstractComponent
{
    use UtcOffsetFormatterTrait;

    #[\Override]
    public function getName(): string
    {
        return 'DAYLIGHT';
    }

    public function setDtStart(\DateTimeInterface $dtstart): self
    {
        $this->removeProperty('DTSTART');
        $this->addProperty(new GenericProperty('DTSTART', new DateTimeValue($dtstart)));
        return $this;
    }

    public function setTzOffsetTo(int $offset): self
    {
        $offsetStr = $this->formatUtcOffset($offset);
        $this->removeProperty('TZOFFSETTO');
        $this->addProperty(new GenericProperty('TZOFFSETTO', new TextValue($offsetStr)));
        return $this;
    }

    public function setTzOffsetFrom(int $offset): self
    {
        $offsetStr = $this->formatUtcOffset($offset);
        $this->removeProperty('TZOFFSETFROM');
        $this->addProperty(new GenericProperty('TZOFFSETFROM', new TextValue($offsetStr)));
        return $this;
    }

    public function setTzName(string $name): self
    {
        $this->removeProperty('TZNAME');
        $this->addProperty(new GenericProperty('TZNAME', new TextValue($name)));
        return $this;
    }

    #[\Override]
    protected function validateSelf(): void
    {
        $dtstart = $this->getProperty('DTSTART');
        if ($dtstart === null) {
            throw new ValidationException('DAYLIGHT component missing required DTSTART property', ValidationException::ERR_TZ_OBSERVANCE_MISSING_DTSTART);
        }

        $tzOffsetTo = $this->getProperty('TZOFFSETTO');
        if ($tzOffsetTo === null) {
            throw new ValidationException('DAYLIGHT component missing required TZOFFSETTO property', ValidationException::ERR_TZ_OBSERVANCE_MISSING_TZOFFSETTO);
        }

        $tzOffsetFrom = $this->getProperty('TZOFFSETFROM');
        if ($tzOffsetFrom === null) {
            throw new ValidationException('DAYLIGHT component missing required TZOFFSETFROM property', ValidationException::ERR_TZ_OBSERVANCE_MISSING_TZOFFSETFROM);
        }
    }

}
