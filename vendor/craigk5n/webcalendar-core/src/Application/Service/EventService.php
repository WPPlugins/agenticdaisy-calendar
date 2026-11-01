<?php

declare(strict_types=1);

namespace WebCalendar\Core\Application\Service;

use WebCalendar\Core\Domain\Entity\Event;
use WebCalendar\Core\Domain\Entity\User;
use WebCalendar\Core\Domain\Exception\AuthorizationException;
use WebCalendar\Core\Domain\Exception\EventNotFoundException;
use WebCalendar\Core\Domain\Repository\EventRepositoryInterface;
use WebCalendar\Core\Domain\Repository\UserRepositoryInterface;
use WebCalendar\Core\Domain\ValueObject\EventId;
use WebCalendar\Core\Domain\ValueObject\DateRange;
use WebCalendar\Core\Domain\ValueObject\EventScope;
use WebCalendar\Core\Domain\ValueObject\EventCollection;
use WebCalendar\Core\Domain\ValueObject\ParticipantStatus;
use WebCalendarDeps\Psr\Log\LoggerInterface;
use WebCalendarDeps\Psr\Log\NullLogger;

/**
 * Service for orchestrating Event-related business logic.
 */
final class EventService
{
    private readonly LoggerInterface $logger;

    public function __construct(
        private readonly EventRepositoryInterface $eventRepository,
        private readonly UserRepositoryInterface $userRepository,
        ?LoggerInterface $logger = null
    ) {
        $this->logger = $logger ?? new NullLogger();
    }

    /**
     * Finds events within a date range, within $scope.
     *
     * The scope is required: see {@see EventScope} for why the unrestricted
     * query has to be named rather than reached by omission.
     */
    public function getEventsInDateRange(
        DateRange $range,
        EventScope $scope,
    ): EventCollection {
        $this->logger->debug('Fetching events in date range', [
            'start' => $range->startDate()->format('c'),
            'end' => $range->endDate()->format('c'),
            'user' => $scope->user()?->login(),
            'access' => $scope->accessLevel(),
            'administrative' => $scope->isAdministrative(),
        ]);
        $events = $this->eventRepository->findByDateRange($range, $scope);
        return new EventCollection($events);
    }

    /**
     * Entries that make $user busy within a range: the ones on their own
     * calendar at every access level, plus other users' entries they are a
     * participant on and have not rejected or deleted.
     *
     * Meant for free/busy answers such as booking slots, which reveal only
     * that the time is taken. Never return these events to a viewer as-is:
     * they include private entries.
     */
    public function getBusyEventsForUser(DateRange $range, User $user): EventCollection
    {
        $login = $user->login();
        $busy = [];
        $invited = [];
        foreach ($this->eventRepository->findByDateRange($range, EventScope::administrative()) as $event) {
            if ($event->createdBy() === $login) {
                $busy[] = $event;
            } else {
                $invited[$event->id()->value()] = $event;
            }
        }

        $declined = [ParticipantStatus::REJECTED->value, ParticipantStatus::DELETED->value];
        $ids = array_map(static fn (Event $e): EventId => $e->id(), array_values($invited));
        foreach ($this->eventRepository->getParticipantsBatch($ids) as $id => $logins) {
            if (!in_array($login, $logins, true) || !isset($invited[$id])) {
                continue;
            }
            $status = $this->eventRepository->getParticipantsWithStatus(new EventId($id))[$login] ?? null;
            if (!in_array($status, $declined, true)) {
                $busy[] = $invited[$id];
            }
        }

        return new EventCollection($busy);
    }

    /**
     * Finds a single event by ID.
     */
    public function getEventById(EventId $id): ?Event
    {
        return $this->eventRepository->findById($id);
    }

    /**
     * Persists a new event.
     *
     * The event must be new (id 0); changes to an existing event go through
     * updateEvent(). Non-admins may only create events they own.
     *
     * @throws \InvalidArgumentException if the event already has an id.
     * @throws AuthorizationException if a non-admin creates an event for
     *   another user.
     */
    public function createEvent(Event $event, User $actor): void
    {
        if ($event->id()->value() !== 0) {
            throw new \InvalidArgumentException(
                'createEvent requires a new event (id 0); use updateEvent'
            );
        }
        if (!$actor->isAdmin() && $event->createdBy() !== $actor->login()) {
            throw AuthorizationException::notSelf(
                'create event',
                $event->createdBy(),
                $actor->login()
            );
        }

        $this->logger->info('Creating new event', [
            'uid' => $event->uid(),
            'name' => $event->name(),
            'actor' => $actor->login()
        ]);
        $this->eventRepository->save($event);
    }

    /**
     * Updates an existing event.
     *
     * @throws EventNotFoundException if the event does not exist.
     * @throws AuthorizationException if the actor is not authorized.
     */
    public function updateEvent(Event $event, User $actor): void
    {
        $existing = $this->eventRepository->findById($event->id());
        if ($existing === null) {
            throw EventNotFoundException::forId($event->id());
        }

        $this->assertCanModify($existing, $actor, 'update event');
        if (
            !$actor->isAdmin()
            && $event->createdBy() !== $existing->createdBy()
        ) {
            throw AuthorizationException::notOwner(
                'reassign event',
                $event->id()->value(),
                $actor->login()
            );
        }

        $this->logger->info('Updating event', [
            'id' => $event->id()->value(),
            'name' => $event->name(),
            'actor' => $actor->login()
        ]);
        $this->eventRepository->save($event);
    }

    /**
     * Deletes an event.
     *
     * @throws EventNotFoundException if the event does not exist.
     * @throws AuthorizationException if the actor is not authorized.
     * @throws \DomainException if the event still has a PENDING order or a
     *         PAID order that took money; cancel or refund it first. Free
     *         RSVPs do not block and are deleted with the event.
     */
    public function deleteEvent(EventId $id, User $actor): void
    {
        $existing = $this->eventRepository->findById($id);
        if ($existing === null) {
            throw EventNotFoundException::forId($id);
        }

        $this->assertCanModify($existing, $actor, 'delete event');

        $this->logger->info('Deleting event', [
            'id' => $id->value(),
            'actor' => $actor->login()
        ]);
        $this->eventRepository->delete($id);
    }

    /**
     * Approves an event for a participant.
     *
     * @throws EventNotFoundException if the event does not exist.
     * @throws \InvalidArgumentException if the participant is not on the event.
     * @throws AuthorizationException if the actor is not the participant or admin.
     */
    public function approveEvent(EventId $id, string $participantLogin, User $actor): void
    {
        $this->assertCanApproveForParticipant($participantLogin, $actor);
        $this->setParticipantStatus($id, $participantLogin, ParticipantStatus::ACCEPTED, $actor);
    }

    /**
     * Rejects an event for a participant.
     *
     * @throws EventNotFoundException if the event does not exist.
     * @throws \InvalidArgumentException if the participant is not on the event.
     * @throws AuthorizationException if the actor is not the participant or admin.
     */
    public function rejectEvent(EventId $id, string $participantLogin, User $actor): void
    {
        $this->assertCanApproveForParticipant($participantLogin, $actor);
        $this->setParticipantStatus($id, $participantLogin, ParticipantStatus::REJECTED, $actor);
    }

    /**
     * Replaces participants on an event.
     *
     * - Validates all logins exist
     * - Deduplicates
     * - Ensures the event creator stays as a participant
     * - New participants get status 'W' (Waiting)
     * - Existing participants keep their current status
     *
     * @param string[] $logins
     * @throws EventNotFoundException if the event does not exist.
     * @throws \InvalidArgumentException if any login does not exist.
     * @throws AuthorizationException if the actor is not authorized.
     */
    public function setParticipants(EventId $id, array $logins, User $actor): void
    {
        $event = $this->findEventOrFail($id);
        $this->assertCanModify($event, $actor, 'set participants');

        $logins = array_values(array_unique($logins));
        $this->assertLoginsExist($logins);

        // Ensure creator is always included
        $creator = $event->createdBy();
        if (!in_array($creator, $logins, true)) {
            $logins[] = $creator;
        }

        $existing = $this->eventRepository->getParticipantsWithStatus($id);

        $merged = [];
        foreach ($logins as $login) {
            $merged[$login] = $existing[$login] ?? ParticipantStatus::WAITING->value;
        }

        $this->logger->info('Setting participants', [
            'event_id' => $id->value(),
            'count' => count($merged),
            'actor' => $actor->login()
        ]);

        $this->eventRepository->saveParticipantsWithStatus($id, $merged);
    }

    /**
     * Adds a single participant to an event.
     *
     * No-op if the participant is already on the event.
     * New participants get status 'W' (Waiting).
     *
     * @throws EventNotFoundException if the event does not exist.
     * @throws \InvalidArgumentException if the login does not exist.
     * @throws AuthorizationException if the actor is not authorized.
     */
    public function addParticipant(EventId $id, string $login, User $actor): void
    {
        $event = $this->findEventOrFail($id);
        $this->assertCanModify($event, $actor, 'add participant');
        $this->assertLoginsExist([$login]);

        $existing = $this->eventRepository->getParticipantsWithStatus($id);
        if (isset($existing[$login])) {
            return;
        }

        $existing[$login] = ParticipantStatus::WAITING->value;

        $this->logger->info('Adding participant', [
            'event_id' => $id->value(),
            'login' => $login,
            'actor' => $actor->login()
        ]);

        $this->eventRepository->saveParticipantsWithStatus($id, $existing);
    }

    /**
     * Removes a participant from an event.
     *
     * No-op if the participant is not on the event.
     * Cannot remove the event creator.
     *
     * @throws EventNotFoundException if the event does not exist.
     * @throws \InvalidArgumentException if attempting to remove the event creator.
     * @throws AuthorizationException if the actor is not authorized.
     */
    public function removeParticipant(EventId $id, string $login, User $actor): void
    {
        $event = $this->findEventOrFail($id);
        $this->assertCanModify($event, $actor, 'remove participant');

        if ($event->createdBy() === $login) {
            throw new \InvalidArgumentException(
                sprintf('Cannot remove event creator "%s" from participants.', $login)
            );
        }

        $existing = $this->eventRepository->getParticipantsWithStatus($id);
        if (!isset($existing[$login])) {
            return;
        }

        unset($existing[$login]);

        $this->logger->info('Removing participant', [
            'event_id' => $id->value(),
            'login' => $login,
            'actor' => $actor->login()
        ]);

        $this->eventRepository->saveParticipantsWithStatus($id, $existing);
    }

    /**
     * Sets the status of a specific participant on an event.
     *
     * Only the participant themself or an admin may change it, the same
     * rule approveEvent() and rejectEvent() apply.
     *
     * @throws AuthorizationException if the actor is not the participant or admin.
     * @throws EventNotFoundException if the event does not exist.
     * @throws \InvalidArgumentException if the participant is not on the event.
     */
    public function setParticipantStatus(
        EventId $id,
        string $login,
        ParticipantStatus $status,
        User $actor
    ): void {
        // Checked first so the participant lookup below is not an oracle for
        // callers who may not act for $login anyway.
        $this->assertCanApproveForParticipant($login, $actor);
        $this->findEventOrFail($id);

        $existing = $this->eventRepository->getParticipantsWithStatus($id);
        if (!isset($existing[$login])) {
            throw new \InvalidArgumentException(
                sprintf('User "%s" is not a participant on event %d.', $login, $id->value())
            );
        }

        $this->logger->info('Setting participant status', [
            'event_id' => $id->value(),
            'login' => $login,
            'status' => $status->value,
            'actor' => $actor->login()
        ]);

        $this->eventRepository->updateParticipantStatus($id, $login, $status->value);
    }

    /**
     * Asserts that the actor can modify the event.
     *
     * Authorization rules:
     * - Admins can modify any event
     * - Users can modify events they created
     */
    private function assertCanModify(Event $event, User $actor, string $action): void
    {
        if ($actor->isAdmin()) {
            return;
        }

        if ($event->createdBy() === $actor->login()) {
            return;
        }

        $this->logger->warning('Authorization denied', [
            'action' => $action,
            'event_id' => $event->id()->value(),
            'actor' => $actor->login(),
            'owner' => $event->createdBy()
        ]);

        throw AuthorizationException::notOwner($action, $event->id()->value(), $actor->login());
    }

    /**
     * Asserts that the actor can approve/reject for the participant.
     *
     * Authorization rules:
     * - Admins can approve/reject for anyone
     * - Users can only approve/reject for themselves
     */
    private function assertCanApproveForParticipant(string $participantLogin, User $actor): void
    {
        if ($actor->isAdmin()) {
            return;
        }

        if ($participantLogin === $actor->login()) {
            return;
        }

        $this->logger->warning('Authorization denied for participant action', [
            'actor' => $actor->login(),
            'participant' => $participantLogin
        ]);

        throw AuthorizationException::notSelf('modify participant status', $participantLogin, $actor->login());
    }

    /**
     * Finds an event by ID or throws.
     *
     * @throws EventNotFoundException
     */
    private function findEventOrFail(EventId $id): Event
    {
        $event = $this->eventRepository->findById($id);
        if ($event === null) {
            throw EventNotFoundException::forId($id);
        }
        return $event;
    }

    /**
     * Validates that all given logins correspond to existing users.
     *
     * @param string[] $logins
     * @throws \InvalidArgumentException if any login does not exist.
     */
    private function assertLoginsExist(array $logins): void
    {
        $invalid = [];
        foreach ($logins as $login) {
            if ($this->userRepository->findByLogin($login) === null) {
                $invalid[] = $login;
            }
        }

        if ($invalid !== []) {
            throw new \InvalidArgumentException(
                sprintf('Unknown user login(s): %s', implode(', ', $invalid))
            );
        }
    }
}
