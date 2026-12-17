import { createHash } from "node:crypto"
import { realpathSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

// Keep the credential outside Vite's file server and separate concurrent worktrees.
export function endpointFile(root: string, mode = "development") {
  const id = createHash("sha256")
    .update(JSON.stringify([realpathSync(root), mode]))
    .digest("hex")
  return join(homedir(), ".cache", "tank-simulator", `${id}.json`)
}
