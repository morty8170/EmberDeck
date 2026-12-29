// The notifications of phones with their whole texts (PhoneSheet.tsx) open from the card and from the message on the deck: a window
// event, heard by PhoneDesk.tsx, so there is one sheet wherever the tap was.
export const openPhoneSheetEvent = "emberdeck:open-phone-notices";
/** `id`: the notification that was tapped. */
export const openPhoneSheet = (id: string) => window.dispatchEvent(new CustomEvent<string>(openPhoneSheetEvent, { detail: id }));
