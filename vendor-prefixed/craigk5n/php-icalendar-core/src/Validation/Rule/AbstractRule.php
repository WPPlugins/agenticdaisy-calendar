<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 27-June-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Validation\Rule;

use WebCalendarDeps\Icalendar\Component\ComponentInterface;
use WebCalendarDeps\Icalendar\Validation\ValidationResult;

abstract class AbstractRule implements RuleInterface
{
    protected function createError(
        string $code,
        string $message,
        string $component,
        ?string $property = null,
        ?string $line = null,
        int $lineNumber = 0
    ): ValidationResult {
        return ValidationResult::fromErrors(
            new \WebCalendarDeps\Icalendar\Validation\ValidationError(
                $code,
                $message,
                $component,
                $property,
                $line,
                $lineNumber,
                \WebCalendarDeps\Icalendar\Validation\ErrorSeverity::ERROR
            )
        );
    }

    protected function createWarning(
        string $code,
        string $message,
        string $component,
        ?string $property = null,
        ?string $line = null,
        int $lineNumber = 0
    ): ValidationResult {
        return ValidationResult::fromErrors(
            new \WebCalendarDeps\Icalendar\Validation\ValidationError(
                $code,
                $message,
                $component,
                $property,
                $line,
                $lineNumber,
                \WebCalendarDeps\Icalendar\Validation\ErrorSeverity::WARNING
            )
        );
    }

    #[\Override]
    public function validate(ComponentInterface $component): ValidationResult
    {
        return ValidationResult::empty();
    }

    #[\Override]
    public function appliesTo(string $componentName): bool
    {
        return true;
    }
}
