import { defineConfig } from "vite"
import { gameBridge } from "./dev/bridge.ts"

export default defineConfig({ plugins: [gameBridge()] })
