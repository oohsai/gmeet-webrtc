# Changelog

This project follows [Semantic Versioning](https://semver.org).

## 1.0.0

First working release.

### Added

- Accept and decline for incoming calls.
- `PORT` and `ICE_SERVERS` settings, `/healthz`, security headers and graceful shutdown.
- Tests, CI and a Dockerfile.
- A new page layout with mute and camera buttons.
- A message limit for each connection.

### Fixed

- The page script crashed on load, so no call could start.
- An ICE candidate crashed the server.
- ICE candidates went to all users.
- The remote video was muted.
- Disconnected users stayed in the contact list.
- Two users could take the same name.
- A second call did not work without a page reload.
- 17 dependency vulnerabilities reported by `npm audit`.
