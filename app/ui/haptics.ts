// Light haptic tap on native shells (decision D6 of the Mountain
// UI/UX pass, 16 Dec 2026), via the official @capacitor/haptics
// plugin. Desktop and web have no haptics to give: this is a no-op
// there. Haptics are decoration around the real action, so any
// failure is swallowed and never breaks what the user tapped.

export async function tapHaptic(): Promise<void> {
  try {
    const { Capacitor } = await import("@capacitor/core");
    if (!Capacitor.isNativePlatform()) return;
    const { Haptics, ImpactStyle } = await import("@capacitor/haptics");
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // No plugin, no motor, no permission: the action still happened.
  }
}
