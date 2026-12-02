"""Copy one AZW3 using the MTP extension shipped with calibre-debug."""

import os
import signal
import sys


class TransferError(Exception):
    def __init__(self, code):
        self.code = code


cancelled = False


def request_cancel(*_):
    global cancelled
    cancelled = True


class TransferStream:
    def __init__(self, stream):
        self.stream = stream

    def read(self, size):
        if cancelled:
            raise InterruptedError("Kindle transfer cancelled")
        return self.stream.read(size)


def scan_kindle(scanner):
    scanner.scan()
    # Paperwhite, Scribe and Colorsoft share this MTP ID. Fire tablets use other IDs.
    matches = [d for d in scanner.devices if (d.vendor_id, d.product_id) == (0x1949, 0x9981)]
    if len(matches) > 1:
        raise TransferError(11)
    if not matches:
        raise TransferError(10)
    return matches[0]


def usb_identity(device):
    return device.busnum, device.devnum, device.vendor_id, device.product_id, device.serial


def documents_target(device):
    matches = []
    for storage in device.storage_info:
        if not storage.get("rw"):
            continue

        def visit(entry, level):
            return level == 0 and entry["is_folder"] and (entry["name"] or "").casefold() == "documents"

        entries, errors = device.get_filesystem(storage["id"], visit)
        if errors:
            raise TransferError(14)
        for entry in entries:
            if entry["parent_id"] in (0, 0xFFFFFFFF) and visit(entry, 0):
                children = [child for child in entries if child["parent_id"] == entry["id"]]
                matches.append((storage["id"], entry["id"], children))

    if len(matches) != 1:
        raise TransferError(14)
    return matches[0]


def transfer(source, filename):
    try:
        from calibre.devices.scanner import DeviceScanner
        from calibre_extensions import libmtp
    except ImportError as error:
        raise TransferError(15) from error

    scanner = DeviceScanner()
    target = scan_kindle(scanner)
    try:
        device = libmtp.Device(
            target.busnum, target.devnum, target.vendor_id, target.product_id,
            target.manufacturer or "", target.product or "", target.serial,
        )
        models = " ".join((target.product or "", device.model_name or "")).casefold()
        if models.strip() and not any(model in models for model in ("kindle", "paperwhite", "scribe", "colorsoft")):
            raise TransferError(10)
        if target.serial and device.serial_number and target.serial != device.serial_number:
            raise TransferError(10)

        storage, parent, children = documents_target(device)
        if any((entry["name"] or "").casefold() == filename.casefold() for entry in children):
            raise TransferError(13)
        if usb_identity(scan_kindle(scanner)) != usb_identity(target):
            raise TransferError(10)
    except libmtp.MTPError as error:
        message = str(error).lower()
        if "no raw devices" in message or "no device with busnum" in message:
            raise TransferError(10) from error
        raise TransferError(12) from error

    if cancelled:
        raise TransferError(14)
    uploaded = None
    try:
        with open(source, "rb") as file:
            size = os.fstat(file.fileno()).st_size
            uploaded, errors = device.put_file(storage, parent, filename, TransferStream(file), size)
        if errors or not uploaded or uploaded["size"] != size or cancelled:
            raise TransferError(14)
    except Exception:
        # The same-name entry was absent before upload and this session owns the device.
        if not uploaded:
            found = device.get_metadata_by_name(storage, parent, (filename,))
            uploaded = found[0] if found else None
        if uploaded and not uploaded["is_folder"]:
            device.delete_object(uploaded["id"])
        raise


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, request_cancel)
    try:
        transfer(*sys.argv[1:])
    except TransferError as error:
        sys.exit(error.code)
    except Exception:
        sys.exit(14)
