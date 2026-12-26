# Security and privacy

## Validate on the server

Everything in a browser can be changed by its user. `exclude`, `include` and `omitFromSnapshot` prevent mistakes. They do not stop anybody from sending `{ "role": "admin" }`. **The backend must check authorization, validate every field and accept only fields the caller may change.** Applying a JSON Patch without such a list is a mass-assignment vulnerability.

## What the library does

- It sends, logs and stores nothing. There is no network, console or storage code; a test checks the source for it.
- Error messages contain paths, never values. `cause` may be an error of your own function; look at it before logging.
- There is no global registry. A tracker holds one baseline, plus one target for each submission you keep.
- `destroy()` drops the snapshots. In a component this happens automatically.
- Nothing is added to the hydration state, and server requests share nothing.

Excluded fields are in `getBaseline()`, `getCurrent()` and `getTarget()`. Do not log these.

## Untrusted input

- The keys `__proto__`, `constructor` and `prototype` are refused in values, paths and configuration (NFP015). A form field cannot have one of these names.
- Only own, enumerable data properties are read. Getters and `toJSON()` are never called, and inherited properties are ignored.
- Cycles, class instances and other unsupported values are refused.
- `maxDepth`, `maxNodes` and `maxOperations` limit the work. Exceeding one throws; a result is never cut off.

Report vulnerabilities as described in [SECURITY.md](https://github.com/Wisen-IT-Solutions-Pvt-Ltd/wisen-ngformpatch/blob/main/SECURITY.md).
