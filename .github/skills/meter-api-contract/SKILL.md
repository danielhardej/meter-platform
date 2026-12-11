---
name: meter-api-contract
description: Checks the readings API against its OpenAPI contract. Use when changing or testing services/readings routes or their tests, or when asked whether the readings API still matches its contract for a meter.
---

# Meter API contract check

1. Read reference/readings-contract.md.
2. Call meter-api list_meter_readings for the meter the user names. If no meter is named, ask for one.
3. Run check-contract.mjs for that meter, exactly as written, from the repository root:
   `node .github/skills/meter-api-contract/check-contract.mjs <meterId>`
   Use forward slashes. Don't add cd, npx, pipes, redirects or extra flags.
4. Report each mismatch: field, expected type and actual value. If there are none, say the readings match the contract.

This is a check, not a fix. Don't edit files. Say where the fix belongs, then stop.
