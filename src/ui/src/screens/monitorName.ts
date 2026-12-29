// What a monitor of the PC is called, everywhere and in both languages: "Monitor 2", with the number Windows shows for it in its own settings.
// Only the host counts (Services/ScreenNumbers.cs); nothing here makes a number out of a place or a device name.
export const monitorName = (number?: number) => (number ? `Monitor ${number}` : "Monitor");
