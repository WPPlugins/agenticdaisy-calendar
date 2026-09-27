<?php
/**
 * @license MIT
 *
 * Modified by webcalendar on 27-September-2026 using {@see https://github.com/BrianHenryIE/strauss}.
 */

declare(strict_types=1);

namespace WebCalendarDeps\Icalendar\Component;

/**
 * Generic component for unknown component types
 */
class GenericComponent extends AbstractComponent
{
    private string $name;

    public function __construct(string $name)
    {
        $this->name = strtoupper($name);
    }

    #[\Override]
    public function getName(): string
    {
        return $this->name;
    }
}
