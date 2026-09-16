<?php

declare(strict_types=1);

namespace WebCalendar\Core\Application\Service;

use WebCalendar\Core\Domain\Entity\User;
use WebCalendar\Core\Domain\ValueObject\DateRange;
use WebCalendar\Core\Domain\ValueObject\EventScope;
use WebCalendarDeps\Icalendar\Component\VCalendar;
use WebCalendarDeps\Icalendar\Component\VFreeBusy;
use WebCalendarDeps\Icalendar\Writer\Writer;
use WebCalendarDeps\Psr\Log\LoggerInterface;
use WebCalendarDeps\Psr\Log\NullLogger;

/**
 * Service for generating calendar feeds (RSS, Free/Busy).
 */
final class FeedService
{
    private readonly LoggerInterface $logger;

    public function __construct(
        private readonly EventService $eventService,
        private readonly string $baseUrl = 'https://example.com/calendar',
        ?LoggerInterface $logger = null
    ) {
        $this->logger = $logger ?? new NullLogger();
    }

    /**
     * Generates an RFC 5545 VFREEBUSY feed.
     *
     * Scoped to $user's own entries.  Other people's public events are not
     * this user's busy time and never belonged in their feed.
     *
     * VFREEBUSY publishes periods without any detail, so the owner's private
     * entries are included by default -- a free/busy feed that hid them would
     * report the owner as free and invite double-booking.  Deployments that
     * would rather publish nothing about private time pass
     * $includePrivate = false, at that cost.
     */
    public function generateFreeBusy(
        User $user,
        DateRange $range,
        bool $includePrivate = true
    ): string {
        $this->logger->debug('Generating FreeBusy feed', [
            'user' => $user->login(),
            'includePrivate' => $includePrivate,
        ]);

        $vcalendar = new VCalendar();
        $vcalendar->setProductId('-//WebCalendar//NONSGML v4.0//EN');
        $vcalendar->setVersion('2.0');

        $vfb = new VFreeBusy();
        $vfb->setUid(bin2hex(random_bytes(16)));
        $vfb->setDtStamp((new \DateTimeImmutable())->format('Ymd\THis\Z'));
        $vfb->setDtStart($range->startDate()->format('Ymd\THis\Z'));
        $vfb->setDtEnd($range->endDate()->format('Ymd\THis\Z'));

        $events = $this->eventService->getEventsInDateRange(
            $range,
            ($includePrivate ? EventScope::forUser($user) : EventScope::publicOnly())
                ->limitedToUsers([$user->login()])
        );

        foreach ($events as $event) {
            $period = sprintf(
                '%s/%s',
                $event->start()->format('Ymd\THis\Z'),
                $event->end()->format('Ymd\THis\Z')
            );
            $vfb->addFreeBusy($period, VFreeBusy::FBTYPE_BUSY);
        }

        $vcalendar->addComponent($vfb);

        $writer = new Writer();
        return $writer->write($vcalendar);
    }

    /**
     * Generates an RSS 2.0 feed of upcoming events.
     *
     * Public entries only.  An RSS item carries the event's name and
     * description, so this feed must never see anything the owner marked
     * private or confidential: passing the owner as $user would widen the
     * query to "public OR created by me", which is everything they own.
     */
    public function generateRss(User $user, DateRange $range): string
    {
        $this->logger->debug('Generating RSS feed', ['user' => $user->login()]);

        $events = $this->eventService->getEventsInDateRange(
            $range,
            EventScope::publicOnly()->limitedToUsers([$user->login()])
        );
        
        $xml = new \SimpleXMLElement('<?xml version="1.0" encoding="UTF-8" ?><rss version="2.0"></rss>');
        $channel = $xml->addChild('channel');
        if ($channel === null) {
            return '';
        }
        $this->addTextChild($channel, 'title', 'Upcoming Events for ' . $user->fullName());
        $this->addTextChild($channel, 'link', $this->baseUrl);
        $this->addTextChild($channel, 'description', 'Calendar events feed');

        foreach ($events as $event) {
            $item = $channel->addChild('item');
            if ($item === null) {
                continue;
            }
            $this->addTextChild($item, 'title', $event->name());
            $this->addTextChild($item, 'description', $event->description());
            $item->addChild('pubDate', $event->start()->format(\DateTimeInterface::RSS));
            $this->addTextChild($item, 'guid', $event->uid());
        }

        $domElement = dom_import_simplexml($xml);
        $dom = $domElement->ownerDocument;
        if (!$dom instanceof \DOMDocument) {
            return '';
        }
        $dom->formatOutput = true;
        return (string)$dom->saveXML();
    }

    /**
     * Adds a text child with proper XML escaping to prevent XSS.
     * 
     * Uses CDATA sections to safely include user-generated content.
     */
    private function addTextChild(\SimpleXMLElement $parent, string $name, string $value): void
    {
        $child = $parent->addChild($name);
        if ($child === null) {
            return; // @codeCoverageIgnore
        }

        $domChild = dom_import_simplexml($child);
        $ownerDocument = $domChild->ownerDocument;
        if (!$ownerDocument instanceof \DOMDocument) {
            return; // @codeCoverageIgnore
        }

        $cdata = $ownerDocument->createCDATASection($value);
        $domChild->appendChild($cdata);
    }
}
