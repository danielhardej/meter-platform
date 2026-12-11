# Readings API contract

`services/readings/openapi.yaml` is the source of truth.

| Operation | Method and path | Purpose | Success |
| --- | --- | --- | --- |
| `getMeter` | `GET /meters/{meterId}` | Get one meter. | `200 Meter` or `404 Problem` |
| `listMeterReadings` | `GET /meters/{meterId}/readings` | List matching interval readings oldest first. `from` and `to` are inclusive NEM dates. | `200 ReadingList` or `404 Problem` |
| `createReading` | `POST /readings` | Store one interval reading. | `201 Reading`, `400 Problem`, or `404 Problem` |

## Fields

| Schema | Field | Type and rule |
| --- | --- | --- |
| Meter | `meterId` | String matching `^M-[0-9]{4}$`; required. |
| Meter | `meterType` | One of `basic`, `interval`, or `smart`; required. |
| Meter | `status` | One of `active` or `inactive`; required. |
| Meter | `installedOn` | Date string; required. |
| Reading | `meterId` | String matching `^M-[0-9]{4}$`; required. |
| Reading | `intervalStart` | Date-time string in NEM time (UTC+10:00); required. |
| Reading | `intervalMinutes` | Integer; one of `5`, `15`, or `30`; required. |
| Reading | `kwh` | Number with minimum `0`; required. |
| Reading | `quality` | One of `A` or `E`; required. |
| ReadingList | `meterId` | String; required. |
| ReadingList | `readings` | Array of `Reading`; required. |
| Problem | `type` | String; required. |
| Problem | `title` | String; required. |
| Problem | `status` | Integer; required. |
| Problem | `detail` | String; optional. |

Errors use RFC 7807 `application/problem+json`. Times are NEM time (+10:00). Responses never contain NMIs or customer details.
