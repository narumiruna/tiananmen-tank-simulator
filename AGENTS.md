# Repository instructions

## Development tools

- With `npm run dev` running and one game tab open, you can use
  `packages/pi-game-bridge/` to inspect game state, runtime errors, and Three.js
  performance, capture the 3D canvas, or edit Itasha drafts.
- When connected, you can use Blender MCP to inspect and edit 3D assets such as
  `art/kestrel.blend`.

## Changelog

- Use `npm run changeset` to add a changelog entry in `.changeset/` for each
  releasable change instead of editing `CHANGELOG.md` by hand.
- Include the affected package, the appropriate version bump (`patch`,
  `minor`, or `major`), and a summary of what changed for users.
- Never use `--empty` or create an empty changeset by hand; omit the changeset
  if the change does not need a release.

For example, to record a bug fix without opening a prompt:

```sh
npm run changeset -- --patch tiananmen-tank-simulator -m "Fix the speed indicator after resetting."
```
