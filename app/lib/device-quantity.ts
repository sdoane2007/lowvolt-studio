export function deviceQuantity(device: { typeId?: string; quantity?: unknown }) {
  return (device.typeId === "patch-panel" || device.typeId === "data-jack") && typeof device.quantity === "number" && Number.isInteger(device.quantity) && device.quantity >= 1 && device.quantity <= 10000 ? device.quantity : 1;
}
