<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 16-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Validation;

/**
 * Error severity levels for validation errors
 */
enum ErrorSeverity: string
{
    case WARNING = 'WARNING';
    case ERROR = 'ERROR';
    case FATAL = 'FATAL';
}
