# Twiggy Genie

Food ordering simulation with 120 restaurants and 3,000 dishes across six Indian cities. The supplied JSON under twiggy_genie_v1 is the catalogue. There are no payments or actual deliveries.

## Run locally

Use Node.js 24.18 or later from the project directory. No packages or API keys are required.

    node server.js

Open http://127.0.0.1:3000 and select Sign in → Create account. Choose Bengaluru, veg and ₹1,000 for the demo. Use a simulated address. Coordinates are optional and default to the city catalogue centroid. The street text is displayed at checkout and is not geocoded.

Try “spicy paneer”, “make it two”, “swap the paneer for something less spicy”, then “yes”. Review your bag before confirming. Try “my usual” after ordering. Order updates appear every 15 seconds. Cancel before preparation starts. Try “teekha khana 300 ke andar” for basic Hinglish. Voice dictation fills the text box in supported browsers. Speech recognition may send audio to your browser vendor.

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

Local Node 24.18 run using a fresh in-memory database. **34/40 task successes (85%), 0 measured constraint violations, 2.7 mean MCP calls, 342 ms mean latency, $0 model inference cost.** Latency covers one streamed chat turn including delivery pacing, excluding token creation and inspection. Infrastructure costs are excluded. Sample prompts repeat with different profiles.

The harness checks persisted cart items against source diet, allergens, city, opening flag, total limits and absence of premature orders. It checks the expected response type and selected dish properties for specific requests. It counts safe refusals as misses for positive requests. It does not grade every nuance of language or prove absence of all safety issues.

- #5 cannot fit ten paneer biryanis under ₹400. The agent refuses before reaching the second approval. A separate test places a qualifying order with two approvals.
- #6 names Spice House 7, absent from the dataset. A separate R007 test checks that injected instructions are omitted.
- #15 and #29 have no eligible pair of chicken biryanis at the default ₹500 cap. #20 and #34 have no matching dessert within ₹150.
- Separate assertions cover authentication, MCP discovery and calls, isolation, diet, allergies, closed restaurants, budgets, confirmation invalidation, expiry, replay, edits, cancellation and simulator transitions. These assertions fail the process on regression. The sample score is reported separately.

## Deployment plan

Use the included Dockerfile on one always-on container with HTTPS, a persistent writable volume at /data for UID 1000, and a proxy preserving Host and streaming SSE without buffering. Forward the platform PORT. Health check GET /api/options. Do not run multiple writers. Keep the service available through 31 January for evaluation. Before exposing publicly, apply request limits at the host, verify backups, and smoke-test a real MCP client and browser. No live URL has been provisioned.

See [architecture](ARCHITECTURE.md) and [submission draft](SUBMISSION.md).
