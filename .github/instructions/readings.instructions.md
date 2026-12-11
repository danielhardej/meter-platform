---
applyTo: "services/readings/**"
---

# Readings service

- `services/readings/openapi.yaml` is the contract. Routes, response mappers and tests must match it. If the contract has to change, change the spec in the same pull request.
- Validate request input with zod at the route edge. Return errors as RFC 7807 `application/problem+json`.
- Meter IDs match `^M-[0-9]{4}$`. Never log or return NMIs or customer details.
- Interval times are NEM time (UTC+10:00).
- When you change routes, mappers or their tests, check them against the contract with the meter-api-contract skill.
