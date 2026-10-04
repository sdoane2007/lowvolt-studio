export const DEVICE_INSTALL_STATUSES = ["NOT_STARTED", "PRE_WIRED", "INSTALLED", "TESTED"] as const;

export type DeviceInstallStatus = (typeof DEVICE_INSTALL_STATUSES)[number];

export const deviceInstallStatusDetails: Record<
  DeviceInstallStatus,
  { label: string; color: string }
> = {
  NOT_STARTED: { label: "Not Started", color: "#7a8a99" },
  PRE_WIRED: { label: "Pre-Wired", color: "#e88916" },
  INSTALLED: { label: "Installed", color: "#1685d6" },
  TESTED: { label: "Tested", color: "#1b9b63" },
};

export function isDeviceInstallStatus(value: unknown): value is DeviceInstallStatus {
  return typeof value === "string" && DEVICE_INSTALL_STATUSES.includes(value as DeviceInstallStatus);
}
