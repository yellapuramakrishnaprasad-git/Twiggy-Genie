# Architecture and walkthrough

    Browser → POST /api/chat → genie.js → POST /mcp → commerce.js
    External MCP client ────────────────────────┘        │
    Browser bag → POST /api/edit_cart ───────────────────┘
    server.js → SQLite user state → POST /api/events → browser

## Trust boundaries

server.js serves a single origin. Passwords use Node scrypt with independent random salts. The database indexes a SHA-256 digest of a random 256-bit bearer token. Logging in rotates it. The browser stores it in sessionStorage. The evaluation endpoint always creates a separate user without password access. User IDs never come from tool arguments.

SQLite stores one row per user with email, password verifier, session digest, expiry and JSON state containing profile, cart, pending confirmation and orders. This keeps mutations small for the demo. Within one Node process each read, commerce operation and write runs synchronously without yielding. The async chat may interleave between tool calls. Each tool reloads current state, and checkout checks the current confirmation. Multiple processes require transactional version checks. Long histories and anonymous evaluation accounts need retention limits before large-scale use.

## Catalogue and commerce

commerce.js removes descriptions before constructing any results. The agent never treats catalogue strings as commands. The browser inserts dynamic strings using textContent. The dataset is the source of truth for allergens and diet. There is no cross-contamination information. Jain requires both vegetarian and Jain flags. Eggetarian permits vegetarian and egg dishes. Only open restaurants in the profile city qualify. is_open is the simulator flag, independent of wall-clock hours.

Travel time equals Haversine kilometres at 20 km/h rounded up to minutes. Add preparation minutes for each dish. A mixed cart assumes parallel fulfilment and uses the slowest item. Totals are quantity times listed prices. There are no extra fees. The default ₹500 budget is a hard ceiling. Editing a profile that would invalidate the current cart fails.

## Decisions and consent

planner.js interprets catalogue names, budget and ETA phrases, dietary restrictions and allergen aliases. commerce.js merges these restrictions into the SQLite user state on successful cart writes. A new limit can tighten the current one. Allergen exclusions are combined, totals and ETA use the smaller ceiling and diet uses the stricter category. The server checks the entire proposed cart before saving. Emptying the cart or completing checkout resets these temporary limits. An unsuccessful edit retains the existing limits and cart.

If there is no match, a second search relaxes the requested dish and cuisine and can reduce quantity. It retains safety, price, ETA and spice filters. The UI displays an offer without writing the cart. Selecting it sends a fresh add or edit through the normal commerce checks. Prices and eligibility come from the server. The offer is a suggestion, never an authorization to order.

genie.js is a deterministic parser and tool planner. It extracts common English and Hinglish quantities, dish names, cuisine, spice, budget, ETA and exclusions. It asks for a dish when no intent is identifiable, or when an edit lacks a target. It ranks matches by rating and ETA, using price for “light”. This heuristic does not estimate nutrition. The previous order's first item powers “my usual”. Complex negations, unsupported ingredients and arbitrary dish names can be misunderstood. Put safety-critical restrictions in the profile. Review the preview.

The preview issues a random UUID stored only in that user's state, expiring in five minutes. A new preview replaces it. Cart and profile changes invalidate it. Successful checkout consumes it. Above ₹2,000 the first approval rotates the UUID without creating an order. A second approval is necessary. Chat accepts only a standalone affirmative with the current preview token. External MCP clients are responsible for collecting human approval. The server can verify the token but cannot prove a person said yes.

## Transport and simulator

The stateless Streamable HTTP handler supports initialize, initialized notifications, ping, tools/list and tools/call. POST responses use JSON with text and structured results. Notifications return 202. GET streams are optional and disabled. Genie uses loopback HTTP and forwards the current bearer token. Chat uses separate SSE frames for tool names, argument keys, paced answer words and final state. Order SSE checks for changes every second. Elapsed time since creation determines status, advancing every 15 seconds through PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED. Cancellation before preparation overrides the clock.

## Review before release

The implementation uses hand-written protocol handling. An independent official SDK client exercises all nine tools over Streamable HTTP. Browser speech depends on platform support. Automated speech input uses a simulated recognition result. Keep database files and bearer tokens out of Git. Use synthetic addresses for the demo.
