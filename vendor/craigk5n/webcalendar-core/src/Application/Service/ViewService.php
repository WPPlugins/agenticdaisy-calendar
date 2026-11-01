<?php

declare(strict_types=1);

namespace WebCalendar\Core\Application\Service;

use WebCalendar\Core\Domain\Entity\User;
use WebCalendar\Core\Domain\Entity\View;
use WebCalendar\Core\Domain\Exception\AuthorizationException;
use WebCalendar\Core\Domain\Repository\ViewRepositoryInterface;
use WebCalendarDeps\Psr\Log\LoggerInterface;
use WebCalendarDeps\Psr\Log\NullLogger;

/**
 * Service for managing custom calendar views.
 */
final class ViewService
{
    private readonly LoggerInterface $logger;

    public function __construct(
        private readonly ViewRepositoryInterface $viewRepository,
        ?LoggerInterface $logger = null
    ) {
        $this->logger = $logger ?? new NullLogger();
    }

    /**
     * Gets all views accessible to a user (global + user-owned).
     * 
     * @return View[]
     */
    public function getViewsForUser(string $login): array
    {
        $global = $this->viewRepository->findAllGlobal();
        $personal = $this->viewRepository->findByOwner($login);
        
        return array_merge($global, $personal);
    }

    /**
     * Creates a new view.
     *
     * A non-admin may only create a personal view of their own; global views
     * are admin-only. Create never overwrites: an existing id must be changed
     * through updateView(), which checks the stored owner.
     *
     * @throws AuthorizationException if actor may not own the new view
     * @throws \DomainException if a view with this id already exists
     */
    public function createView(View $view, User $actor): void
    {
        $this->assertCanOwn($view, $actor, 'create view');

        if ($this->viewRepository->findById($view->id()) !== null) {
            throw new \DomainException(sprintf('View with ID %d already exists.', $view->id()));
        }

        $this->logger->info('View created', ['id' => $view->id(), 'actor' => $actor->login()]);
        $this->viewRepository->save($view);
    }

    /**
     * Updates an existing view.
     *
     * The stored view decides who may change it; the new values must also
     * be ones the actor could create, so a non-admin cannot hand the view
     * to someone else or make it global.
     *
     * @throws \DomainException if the view does not exist.
     * @throws AuthorizationException if actor is not the owner or admin
     */
    public function updateView(View $view, User $actor): void
    {
        $existing = $this->viewRepository->findById($view->id());
        if ($existing === null) {
            throw new \DomainException(sprintf('View with ID %d not found.', $view->id()));
        }

        $this->assertCanModify($existing, $actor, 'update view');
        $this->assertCanOwn($view, $actor, 'update view');

        $this->logger->info('View updated', ['id' => $view->id(), 'actor' => $actor->login()]);
        $this->viewRepository->save($view);
    }

    /**
     * Deletes a view.
     *
     * @throws \DomainException if the view does not exist.
     * @throws AuthorizationException if actor is not the owner or admin
     */
    public function deleteView(int $id, User $actor): void
    {
        $view = $this->viewRepository->findById($id);
        if ($view === null) {
            throw new \DomainException(sprintf('View with ID %d not found.', $id));
        }

        $this->assertCanModify($view, $actor, 'delete view');
        $this->logger->info('View deleted', ['id' => $id, 'actor' => $actor->login()]);
        $this->viewRepository->delete($id);
    }

    /**
     * Gets all users assigned to a view.
     * @return string[]
     */
    public function getViewUsers(int $viewId): array
    {
        return $this->viewRepository->getUsers($viewId);
    }

    /**
     * Assigns users to a view.
     *
     * @throws \DomainException if the view does not exist.
     * @throws AuthorizationException if actor is not the owner or admin
     * @param string[] $logins
     */
    public function setViewUsers(int $viewId, array $logins, User $actor): void
    {
        $view = $this->viewRepository->findById($viewId);
        if ($view === null) {
            throw new \DomainException(sprintf('View with ID %d not found.', $viewId));
        }

        $this->assertCanModify($view, $actor, 'modify view users');
        $this->logger->info('View users updated', ['view_id' => $viewId, 'users' => $logins, 'actor' => $actor->login()]);
        $this->viewRepository->setUsers($viewId, $logins);
    }

    /**
     * Asserts that the actor may give a view these owner and global values.
     */
    private function assertCanOwn(View $view, User $actor, string $action): void
    {
        if ($actor->isAdmin()) {
            return;
        }

        if ($view->isGlobal()) {
            throw AuthorizationException::adminRequired($action . ' (global)');
        }

        if ($view->owner() !== $actor->login()) {
            throw AuthorizationException::notOwner($action, $view->id(), $actor->login());
        }
    }

    /**
     * Asserts that the actor can modify the view.
     */
    private function assertCanModify(View $view, User $actor, string $action): void
    {
        if ($actor->isAdmin()) {
            return;
        }

        if ($view->owner() === $actor->login()) {
            return;
        }

        throw AuthorizationException::notOwner($action, $view->id(), $actor->login());
    }
}
