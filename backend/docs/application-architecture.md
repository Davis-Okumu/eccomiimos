# ECCOMIIMOS Application Architecture

## Architecture

Modular monolith using Node.js, Express and MySQL.

The application supports 38 business modules and four
independent API interfaces.

## Interfaces

- /api/v1/public
- /api/v1/admin
- /api/v1/client
- /api/v1/webhooks

The public interface exposes published content and
explicitly approved public operations.

Administrator and client interfaces require separate
authenticated session contexts.

Webhook handlers require provider-specific verification.

## Middleware order

1. Request identifier
2. Request context
3. Structured request logging
4. Security headers
5. Cache restrictions
6. Interface-specific CORS
7. Rate limiting
8. Request parsing
9. Authentication
10. Account security requirements
11. CSRF protection
12. Route-specific validation and authorization
13. Controller
14. Error serialization

## Authentication contract

Only trusted session resolution middleware may assign req.auth.

Expected internal fields:

- actorType: admin or client
- actorId: database identifier represented as a string
- sessionId: verified session identifier
- csrfTokenHash: server-side CSRF token hash
- mfaVerified: boolean
- emailVerified: boolean
- permissions: verified permission objects

Permission objects contain resource, action and accessScope.

The authentication module must verify account status,
session expiry, idle expiry, revocation and security state
before assigning the request authentication context.

No request body, query parameter or client-provided header
may directly populate req.auth.

## Authorization

Administrator operations require explicit permissions.

Client operations require ownership checks in addition to
authentication and permission checks.

Assigned-resource permissions require assignment verification.

Repositories must enforce ownership or assignment restrictions
inside database queries and transactions.

## CSRF

Session-authenticated mutations require a trusted origin and
a token matching the verified session's stored CSRF hash.

Authentication endpoints must separately implement protection
for login, logout, MFA, password changes and recovery.

## Validation

Validated request data is stored in req.validated.

Controllers must use validated data instead of unrestricted
request bodies or query parameters.

SQL values must use bound parameters.

## Uploads

Buffered uploads are intentionally restricted in size.

File signatures are checked before storage.

Large uploads require the future streaming storage service.

Uploaded documents are private unless explicitly published.

File signature detection is not malware scanning.

## Idempotency

Idempotency-Key is validated at the request boundary.

Persistent deduplication, request fingerprints, response replay
and transactional locking must be implemented in the business
service using migration 040.

Header validation alone does not guarantee idempotency.

## Health

GET /health/live
GET /health/ready

Readiness requires the application and database to be ready.

## Deployment

The application assumes a single process until shared rate-limit
storage and distributed job coordination are installed.

TRUST_PROXY=true assumes one trusted reverse proxy hop.

Direct access to the origin must be prevented in that deployment.

## Execution policy

Database provisioning, migrations, seeds, administrator creation,
runtime tests and deployment remain deferred until implementation
is complete.
