<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 30-June-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Validation\Rule;

use WebCalendarDeps\Icalendar\Component\ComponentInterface;
use WebCalendarDeps\Icalendar\Validation\ValidationResult;

interface RuleInterface
{
    public function validate(ComponentInterface $component): ValidationResult;

    public function appliesTo(string $componentName): bool;
}
