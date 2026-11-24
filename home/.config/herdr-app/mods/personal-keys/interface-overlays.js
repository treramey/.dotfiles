// Call from the serialized key receiver: preserve an open interface and its form/search state.
export async function openSingleInterface(name, execute, openPrompt = null) {
  const status = await execute("herdr-app", ["status"]);
  if (status.code !== 0) throw new Error(status.stderr || "Interface guard: couldn't read overlays");
  const snapshot = JSON.parse(status.stdout);
  if (!Array.isArray(snapshot.overlays) || !snapshot.overlays.every(value => typeof value === "string")) {
    throw new Error("Interface guard: invalid overlay status");
  }
  if (snapshot.overlays.includes(name)) return;
  if (openPrompt) return openPrompt();
  const result = await execute("herdr-app", ["do", "mod.open", JSON.stringify({ name })]);
  if (result.code !== 0) throw new Error(result.stderr || result.stdout || "Interface guard: couldn't open interface");
  const response = JSON.parse(result.stdout);
  if (response.error) throw new Error(response.error);
}
