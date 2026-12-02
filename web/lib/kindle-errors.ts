const kindleUsbErrorCodes = [
  "disabled", "requestNotAllowed", "invalidBook", "tooLarge", "calibreMissing",
  "deviceMissing", "multipleDevices", "deviceBusy", "alreadyExists",
  "conversionFailed", "transferFailed",
] as const;

export type KindleUsbErrorCode = (typeof kindleUsbErrorCodes)[number];

export function isKindleUsbErrorCode(value: unknown): value is KindleUsbErrorCode {
  return kindleUsbErrorCodes.some((code) => code === value);
}

export class KindleUsbError extends Error {
  constructor(public readonly code: KindleUsbErrorCode, options?: ErrorOptions) {
    super(code, options);
    this.name = "KindleUsbError";
  }
}
