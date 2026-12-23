// What every group of a device's settings gets.
import type { RemoteDeviceInfo, RemoteStatus } from "../../../commands";
import type { DeviceLayout } from "../../../types";
import type { DeviceEdit } from "../../deviceLayoutEdit";
import type { Side } from "../../layout/types";

export interface GroupProps {
  device: RemoteDeviceInfo;
  status: RemoteStatus;
  take: (status: RemoteStatus | undefined) => unknown;
  /** The changes for this device (deviceLayoutEdit.ts). */
  edit: DeviceEdit;
  /** Its layout as it shows it: its own, else the defaults of its form (its first change then makes one). */
  shown: DeviceLayout;
  /** The other devices that use the same layout. */
  others: readonly RemoteDeviceInfo[];
  /** Whether the PC shows a dashboard of its own (every usage but "nur Handy & Tablet"). */
  pcShows: boolean;
}

/** What the picture of the device beside the settings shows: the studio itself fits (studio/contract.ts). */
export interface SettingsStage { page: number; side: Side; showPage(index: number): void }
