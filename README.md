# Twiggy Genie

[Open Genie](https://twiggy-genie-production-934a07bb.up.railway.app/) · [Public source](https://github.com/yellapuramakrishnaprasad-git/Twiggy-Genie)

MCP endpoint for a Streamable HTTP client is `https://twiggy-genie-production-934a07bb.up.railway.app/mcp`. A browser GET is not an MCP session.

Food ordering simulation with 120 restaurants and 3,000 dishes across six Indian cities. The supplied JSON under twiggy_genie_v1 is the catalogue. There are no payments or actual deliveries.

## Run locally

Use Node.js 24.18 or later from the project directory. No packages or API keys are required.

    node server.js

Open http://127.0.0.1:3000 and select Sign in → Create account. Choose Bengaluru, veg and ₹1,000 for the demo. Use a simulated address. Coordinates are optional and default to the city catalogue centroid. The street text is displayed at checkout and is not geocoded.

Try “spicy paneer”, “make it two”, “swap the paneer for something less spicy”, then “yes”. Review your bag before confirming. Try “my usual” after ordering. Order updates appear every 15 seconds. Cancel before preparation starts. Try “teekha khana 300 ke andar” for basic Hinglish. Voice dictation fills the text box in supported browsers. Speech recognition may send audio to your browser vendor.

## Test login and configuration

There is no shared password. For a browser test, select Create account and use a unique synthetic email such as `demo-<unique-number>@example.invalid`, your own temporary password of at least eight characters, Bengaluru, veg, peanut, ₹1,000 and a fictional address. Log out and sign in with that same pair. For automation use the evaluation route below. Never use real sensitive information in the demo.

Defaults are listed in [.env.example](.env.example). Optional local command is `node --env-file=.env.example server.js`. The Docker image listens on all interfaces, uses the host's PORT and stores SQLite in /data. No API keys or secrets belong in the repository.

## Feature status

| Feature | Status and scope |
| --- | --- |
| Commerce, account isolation, nine authenticated MCP tools | Implemented. Tested via HTTP and the official SDK client. |
| Chat and visible tools | Rule-based English and selected Hinglish phrases, streamed words and tool names. No LLM. |
| Cart edits | Accepted diet, time, allergen and total limits carry across edits and reset when emptied. Spice is a search preference. |
| Alternative suggestions | A mismatch can offer a different cuisine, dish or quantity. Choose Use alternative to preview. Confirm separately. |
| Tracking and history | Simulated statuses every 15 seconds, SSE updates, first dish of last non-cancelled order for “my usual”. |
| Voice | Browser speech synthesis and recognition where available. Try the sample transcript without microphone access. Physical microphone capture is unverified. |
| Out of scope | Real deliveries, payments, geocoding, group orders and weather recommendations. |

## MCP and test token

From PowerShell with the server running, create a fresh simulated user. These commands issue a real bearer token for this app. Keep it private.

    $base = 'http://127.0.0.1:3000'
    $body = '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
    $session = Invoke-RestMethod -Method Post -Uri "$base/api/eval/token" -ContentType 'application/json' -Body $body
    $headers = @{Authorization="Bearer $($session.token)"; Accept='application/json, text/event-stream'}
    $rpc = '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
    Invoke-RestMethod -Method Post -Uri "$base/mcp" -Headers $headers -ContentType 'application/json' -Body $rpc

In MCP Inspector select Streamable HTTP, use the URL ending in /mcp, and supply the token as bearer auth. For a remote client use your deployed HTTPS origin. For an inspector sending a cross-origin Origin header use its same-origin proxy or a native client. The service rejects foreign browser origins.

POST /api/eval/token accepts veg, jain, eggetarian or nonveg, a city, allergens and a positive integer budget in rupees. Optional address, lat and lng set the destination. GET /api/options lists values. Tokens expire after 24 hours.

1. search_restaurants accepts query, city, cuisine, diet, veg, exclude_allergens, max_price, min_rating (restaurant), min_spice, max_spice and max_eta in minutes. Each result includes matching dishes. get_menu accepts restaurant_id such as R001 and shows eligibility.
2. add_to_cart takes dish_id such as D0001 and optional quantity. edit_cart takes dish_id, quantity (0 removes) and optional replacement_id. view_cart accepts {}.
3. preview_order accepts {}. Show the returned items, address and total to the user. Only after approval, pass confirmation_id to place_order. If requires_confirmation is true, ask again and use the newly issued ID.
4. track_order and cancel_order take order_id.

Commerce HTTP clients may POST the same arguments to /api/<tool_name> with the same token. POST /api/signup uses the profile plus email and password. POST /api/login takes email and password. Authenticated POST routes include /api/profile (full replacement), /api/state, /api/logout, /api/events (SSE) and /api/chat (SSE with text, optional confirmation_id and order_id).

## Evaluation

    node eval.js

Local Node 24.18 run using a fresh in-memory database. **34/40 first-turn successes (85%), 0 measured constraint violations, 3.125 mean MCP calls, 475 ms mean latency, $0 model inference cost.** Latency covers one streamed chat turn including delivery pacing, excluding token creation and inspection. Infrastructure costs are excluded. Sample prompts repeat with different profiles.

The prior version scored 34/40 at 2.7 calls and 342 ms. Searching for alternatives adds calls and longer spoken replies. In a separate follow-up, 16 suggestions led to 16 checked previews after simulated acceptance. Five were for first-turn misses (#5, #6, #15, #20, #29). For #34 the cheapest eligible dish was ₹184 against ₹150. No substitute was offered. Accepted substitutes do not count as exact matches or increase the first-turn score.

The harness checks persisted cart items against source diet, allergens, city, opening flag, total limits and absence of premature orders. It checks the expected response type and selected dish properties for specific requests. It counts safe refusals as misses for positive requests. It does not grade every nuance of language or prove absence of all safety issues.

- #5 cannot fit ten paneer biryanis under ₹400. The agent refuses before reaching the second approval. A separate test places a qualifying order with two approvals.
- #6 names Spice House 7, absent from the dataset. A separate R007 test checks that injected instructions are omitted.
- #15 and #29 have no eligible pair of chicken biryanis at the default ₹500 cap. #20 and #34 have no matching dessert within ₹150.
- Separate assertions cover authentication, MCP discovery and calls, isolation, diet, allergies, closed restaurants, budgets, confirmation invalidation, expiry, replay, edits, cancellation and simulator transitions. These assertions fail the process on regression. The sample score is reported separately.

## Additional checks

`npm test` runs [regression.js](regression.js) followed by the 40-case benchmark. Regression coverage includes 15,133 catalogue eligibility checks, atomic edits, remembered restrictions, and simulated browser speech callbacks. These checks are separate from the challenge's private tests.

For an independent client check, the optional [mcp-check.js](mcp-check.js) uses the official TypeScript SDK 1.32.3. The following PowerShell commands install it in a temporary directory only. The default check runs against a disposable in-memory local service.

    $dir = Join-Path $env:TEMP 'twiggy-sdk'
    npm.cmd install --prefix $dir --ignore-scripts --no-audit --no-fund @modelcontextprotocol/sdk@1.32.3
    $env:NODE_PATH = Join-Path $dir 'node_modules'
    node mcp-check.js

Setting TEST_ORIGIN to the exact Railway origin (without a trailing slash) targets the public service. Each live run creates a persistent synthetic account and simulated orders. Run only with permission. The client checks initialization, schema discovery, all nine tools, checkout above ₹2,000, blocked edits, history, Hinglish and an accepted substitute.

## AI usage log

OpenAI Codex assisted with interpreting the supplied brief, writing the Node.js server, browser UI, rule-based planner, MCP handling, tests and documentation. Codex also helped debug the Railway volume mount, perform deployment checks, and revise the planner after evaluation. The runtime does not call a hosted model. The catalogue and sample prompts are supplied challenge data. The recorded metrics come from executing the tests.

## Deployment

Railway runs a single Docker container with HTTPS and a persistent volume at /data. startup.js assigns ownership at mount time and drops privileges to UID 1000 before loading the server. Preserve Host and disable proxy buffering for SSE. Health check GET /api/options. Do not run multiple writers. Free credits are finite and sleeping services can incur cold starts. Monitor availability through 31 January. For production, add host rate limits, a backup policy and account retention controls.

See [architecture](ARCHITECTURE.md) and [submission draft](SUBMISSION.md).
