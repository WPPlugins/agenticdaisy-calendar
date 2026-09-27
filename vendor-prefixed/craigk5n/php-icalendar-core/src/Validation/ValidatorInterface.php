<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 27-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Validation;

use WebCalendarDeps\Icalendar\Component\ComponentInterface;
use WebCalendarDeps\Icalendar\Component\VCalendar;
use WebCalendarDeps\Icalendar\Property\PropertyInterface;

interface ValidatorInterface
{
    public function validate(VCalendar $calendar): ValidationResult;

    public function validateSingleComponent(ComponentInterface $component): ValidationResult;

    public function validateProperty(PropertyInterface $property): ValidationResult;

    public function isValid(VCalendar $calendar): bool;

    /** @return array{WARNING: int, ERROR: int, FATAL: int} */
    public function getErrorCounts(VCalendar $calendar): array;
}
