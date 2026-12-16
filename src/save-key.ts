export function gameSaveKey(
  path: string,
  slot: "drive" | "survival" | "developer" | "developer-settings",
) {
  const directory = path.replace(/\/index\.html$/, "/").replace(/\/+$/, "")
  return `tiananmen-tank-simulator.${slot}.v1:${directory || "/"}`
}
