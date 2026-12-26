# Security policy

## Supported versions

| Version | Supported |
|---|---|
| 0.1.x | Yes |

## Reporting a vulnerability

Please report security issues privately to [info@wisenitsolutions.com](mailto:info@wisenitsolutions.com), not in a public issue. Include the version, a description and, if possible, a minimal reproduction without personal data. We aim to acknowledge reports within five working days.

## Scope and design

wisen-ngformpatch creates payloads in the browser. It:

- contains no network, storage or logging code;
- never puts form values into error messages;
- refuses `__proto__`, `constructor` and `prototype` as property names;
- does not call getters or `toJSON()`;
- limits depth, size and the number of operations.

Excluding a field is not access control. Anyone can send any request, so the backend must check authorization, validate every value and accept only the fields a caller may change. See [docs/security.md](docs/security.md).
