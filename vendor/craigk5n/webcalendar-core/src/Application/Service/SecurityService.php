<?php

declare(strict_types=1);

namespace WebCalendar\Core\Application\Service;

use WebCalendar\Core\Domain\Repository\TokenRepositoryInterface;
use WebCalendarDeps\Psr\Log\LoggerInterface;
use WebCalendarDeps\Psr\Log\NullLogger;

/**
 * Service for security utilities (tokens, CSRF, sanitization).
 */
final class SecurityService
{
    private readonly LoggerInterface $logger;

    public function __construct(
        private readonly string $secretKey,
        private readonly TokenRepositoryInterface $tokenRepository,
        private readonly int $sessionTtl = 86400,
        private readonly int $csrfTtl = 3600,
        ?LoggerInterface $logger = null,
    ) {
        $this->logger = $logger ?? new NullLogger();
    }

    /**
     * Generates a session token for a user.
     */
    public function generateToken(string $login): string
    {
        $token = hash_hmac('sha256', bin2hex(random_bytes(32)), $this->secretKey);
        
        $this->tokenRepository->store(
            $token,
            'session',
            $login,
            $this->sessionTtl
        );

        $this->logger->debug('Generated session token', ['login' => $login]);
        
        return $token;
    }

    /**
     * Validates a session token against the expected user.
     */
    public function validateToken(string $token, string $login): bool
    {
        $valid = $this->tokenRepository->validate($token, 'session', $login);
        
        if (!$valid) {
            $this->logger->warning('Invalid session token', ['login' => $login]);
        }
        
        return $valid;
    }

    /**
     * Invalidates a session token.
     */
    public function invalidateToken(string $token): void
    {
        $this->tokenRepository->delete($token, 'session');
        $this->logger->debug('Invalidated session token');
    }

    /**
     * Invalidates all sessions for a user.
     */
    public function invalidateAllSessionsForUser(string $login): void
    {
        $this->tokenRepository->deleteByData('session', $login);
        $this->logger->info('Invalidated all sessions for user', ['login' => $login]);
    }

    /**
     * Generates a CSRF token, optionally bound to a session.
     */
    public function generateCsrfToken(string $sessionId = ''): string
    {
        $token = bin2hex(random_bytes(32));
        
        $this->tokenRepository->store(
            $token,
            'csrf',
            $sessionId,
            $this->csrfTtl
        );

        $this->logger->debug('Generated CSRF token');
        
        return $token;
    }

    /**
     * Validates and consumes a CSRF token (single-use).
     */
    public function validateCsrfToken(string $token, string $sessionId = ''): bool
    {
        $valid = $this->tokenRepository->validate($token, 'csrf', $sessionId);

        if ($valid) {
            // Consume the token so it cannot be reused
            $this->tokenRepository->delete($token, 'csrf');
            $this->logger->debug('CSRF token consumed');
        } else {
            $this->logger->warning('Invalid CSRF token');
        }

        return $valid;
    }

    /**
     * Cleans up expired tokens.
     */
    public function cleanupExpiredTokens(): void
    {
        $this->tokenRepository->deleteExpired();
        $this->logger->debug('Cleaned up expired tokens');
    }

    /**
     * Sanitizes HTML content.
     */
    public function sanitizeHtml(string $html): string
    {
        return htmlspecialchars($html, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }
}
