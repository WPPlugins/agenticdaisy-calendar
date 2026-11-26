<?php
declare(strict_types=1);

namespace WebCalendar\WP\Database;

defined( 'ABSPATH' ) || exit;

/**
 * A category's description: a note for the people who choose categories when
 * they add or edit events, never shown to visitors (wordpress.org support:
 * "visible to people creating or editing events, but not to viewers").
 *
 * Core's Category has no description, so it is kept here, in one option,
 * keyed like the categories table by id and owner. New categories take the
 * id MAX(cat_id)+1, so a deleted category's description would be inherited
 * by the next one created: every category delete path calls delete().
 */
final class CategoryDescriptions {

	/** Not autoloaded: only the categories endpoint reads it. */
	public const OPTION = 'webcal_category_descriptions';

	/** Long enough for a sentence or two of guidance, short enough to show under a checkbox. */
	public const MAX_LENGTH = 300;

	/**
	 * @param int    $id    Category id.
	 * @param string $owner Category owner; '' for a global category.
	 *
	 * @psalm-suppress PossiblyUnusedMethod -- Called from CategoriesController's REST callbacks, which Psalm does not follow.
	 */
	public function get( int $id, string $owner ): string {
		return $this->all()[ self::key( $id, $owner ) ] ?? '';
	}

	/**
	 * Save a description; an empty one removes it. Plain text only.
	 *
	 * @param int    $id          Category id.
	 * @param string $owner       Category owner; '' for a global category.
	 * @param string $description The description.
	 *
	 * @psalm-suppress PossiblyUnusedMethod -- Called from CategoriesController's REST callbacks, which Psalm does not follow.
	 */
	public function set( int $id, string $owner, string $description ): void {
		$text = mb_substr( sanitize_textarea_field( $description ), 0, self::MAX_LENGTH );
		$all  = $this->all();
		if ( '' === $text ) {
			unset( $all[ self::key( $id, $owner ) ] );
		} else {
			$all[ self::key( $id, $owner ) ] = $text;
		}
		update_option( self::OPTION, $all, false );
	}

	/**
	 * @param int    $id    Category id.
	 * @param string $owner Category owner; '' for a global category.
	 *
	 * @psalm-suppress PossiblyUnusedMethod -- Called from CategoriesController's REST callbacks, which Psalm does not follow.
	 */
	public function delete( int $id, string $owner ): void {
		$all = $this->all();
		$key = self::key( $id, $owner );
		if ( ! isset( $all[ $key ] ) ) {
			return;
		}
		unset( $all[ $key ] );
		update_option( self::OPTION, $all, false );
	}

	/**
	 * Hand one owner's descriptions to another, as UserLifecycle hands over
	 * their categories when a WordPress user is deleted. Where the new owner
	 * already has the same category, theirs is kept, as the rows are.
	 *
	 * @param string $old Login being retired.
	 * @param string $new Login taking over.
	 */
	public function move_owner( string $old, string $new ): void {
		if ( '' === $old ) {
			return;
		}
		$all     = $this->all();
		$suffix  = ':' . $old;
		$changed = false;
		foreach ( $all as $key => $text ) {
			if ( ! str_ends_with( $key, $suffix ) ) {
				continue;
			}
			$moved = substr( $key, 0, -strlen( $suffix ) ) . ':' . $new;
			if ( ! isset( $all[ $moved ] ) ) {
				$all[ $moved ] = $text;
			}
			unset( $all[ $key ] );
			$changed = true;
		}
		if ( $changed ) {
			update_option( self::OPTION, $all, false );
		}
	}

	/**
	 * @return array<string, string>
	 */
	private function all(): array {
		$stored = get_option( self::OPTION, [] );
		if ( ! is_array( $stored ) ) {
			return [];
		}
		return array_filter( $stored, 'is_string' );
	}

	private static function key( int $id, string $owner ): string {
		return $id . ':' . $owner;
	}
}
