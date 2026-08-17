<?php

declare(strict_types=1);

namespace WebCalendar\Core\Application\Service;

use WebCalendar\Core\Domain\Entity\Category;
use WebCalendar\Core\Domain\Entity\User;
use WebCalendar\Core\Domain\Exception\AuthorizationException;
use WebCalendar\Core\Domain\Repository\CategoryRepositoryInterface;
use WebCalendar\Core\Domain\ValueObject\EventId;
use WebCalendarDeps\Psr\Log\LoggerInterface;
use WebCalendarDeps\Psr\Log\NullLogger;

/**
 * Service for managing event categories.
 */
final class CategoryService
{
    private readonly LoggerInterface $logger;

    public function __construct(
        private readonly CategoryRepositoryInterface $categoryRepository,
        ?LoggerInterface $logger = null
    ) {
        $this->logger = $logger ?? new NullLogger();
    }

    /**
     * Gets all categories accessible to a user (global + user-owned).
     * 
     * @return Category[]
     */
    public function getCategoriesForUser(string $login): array
    {
        $global = $this->categoryRepository->findAllGlobal();
        $personal = $this->categoryRepository->findByOwner($login);
        
        return array_merge($global, $personal);
    }

    /**
     * All tags, ordered by name — Epic 23. Tags are global, flat labels
     * stored as a category variant; category listings never include them.
     *
     * @return Category[]
     */
    public function getAllTags(): array
    {
        return $this->categoryRepository->findAllTags();
    }

    /**
     * Returns the tag already stored under this name (case-insensitive),
     * or creates it. Import paths use this so repeated imports never
     * duplicate tags.
     */
    public function matchOrCreateTag(string $name, User $actor): Category
    {
        $existing = $this->categoryRepository->findTagByName($name);
        if ($existing !== null) {
            return $existing;
        }

        $tag = new Category(
            id: $this->categoryRepository->nextId(),
            owner: null,
            name: $name,
            color: null,
            enabled: true,
            isTag: true,
        );
        $this->logger->info('Tag created', ['id' => $tag->id(), 'name' => $tag->name(), 'actor' => $actor->login()]);
        $this->categoryRepository->save($tag);

        return $tag;
    }

    /**
     * Creates a new category.
     */
    public function createCategory(Category $category, User $actor): void
    {
        $this->logger->info('Category created', ['id' => $category->id(), 'name' => $category->name(), 'actor' => $actor->login()]);
        $this->categoryRepository->save($category);
    }

    /**
     * Updates an existing category.
     * 
     * @throws AuthorizationException if actor is not the owner or admin
     */
    public function updateCategory(Category $category, User $actor): void
    {
        $this->assertCanModify($category, $actor, 'update category');
        $this->logger->info('Category updated', ['id' => $category->id(), 'actor' => $actor->login()]);
        $this->categoryRepository->save($category);
    }

    /**
     * Deletes a category identified by its composite primary key
     * `(cat_id, cat_owner)`. Pass `null` (or `''`) for the owner to
     * target a global category. Required because a single `cat_id`
     * can name both a global row and a user-owned row.
     *
     * @throws \DomainException if the category does not exist.
     * @throws AuthorizationException if actor is not the owner or admin
     */
    public function deleteCategory(int $id, ?string $owner, User $actor): void
    {
        $ownerKey = $owner ?? '';
        $category = $this->categoryRepository->findByCompositeKey($id, $ownerKey);
        if ($category === null) {
            throw new \DomainException(sprintf(
                'Category with ID %d and owner "%s" not found.',
                $id,
                $ownerKey,
            ));
        }

        $this->assertCanModify($category, $actor, 'delete category');
        $this->logger->info('Category deleted', [
            'id' => $id,
            'owner' => $ownerKey,
            'actor' => $actor->login(),
        ]);
        $this->categoryRepository->deleteByCompositeKey($id, $ownerKey);
    }

    /**
     * Assigns multiple categories to an event for a specific user.
     * 
     * @param int[] $categoryIds
     */
    public function assignToEvent(EventId $eventId, string $userLogin, array $categoryIds, User $actor): void
    {
        // User can only assign categories to their own events, or admin can assign to any
        if (!$actor->isAdmin() && $actor->login() !== $userLogin) {
            throw AuthorizationException::notOwner('assign categories', $eventId->value(), $actor->login());
        }
        
        $this->logger->debug('Categories assigned to event', ['event_id' => $eventId->value(), 'categories' => $categoryIds]);
        $this->categoryRepository->assignToEvent($eventId, $userLogin, $categoryIds);
    }

    /**
     * Asserts that the actor can modify the category.
     */
    private function assertCanModify(Category $category, User $actor, string $action): void
    {
        if ($actor->isAdmin()) {
            return;
        }

        $owner = $category->owner();
        if ($owner === null || $owner === '') {
            // Global category - only admin can modify
            throw AuthorizationException::adminRequired($action);
        }

        if ($owner === $actor->login()) {
            return;
        }

        throw AuthorizationException::notOwner($action, $category->id(), $actor->login());
    }
}
